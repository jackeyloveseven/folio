"""
Zero-quota local OCR using CherryStudio's pre-installed PP-OCRv6 ONNX models.

Auto-discovers:
  %APPDATA%/CherryStudio/Runtime/models/pp-ocrv6/
    - PP-OCRv6_medium_det.onnx
    - PP-OCRv6_medium_rec.onnx
    - ppocrv6_dict.txt

Usage (recommended via uv for isolated deps):
  uv run --with rapidocr-onnxruntime --with pillow --with numpy --with requests \\
    python scripts/local-ocr.py --image docs/assets/folio-poster.jpg

  uv run --with rapidocr-onnxruntime --with pillow --with numpy --with requests \\
    python scripts/local-ocr.py --doc-id <id> --max-images 2
"""

from __future__ import annotations

import argparse
import inspect
import io
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DOCS_FILE = ROOT / "server" / "data" / "documents.json"


def find_ppocrv6_dir() -> Path | None:
    appdata = os.environ.get("APPDATA", "")
    candidates = [
        Path(appdata) / "CherryStudio" / "Runtime" / "models" / "pp-ocrv6",
        Path.home() / "AppData" / "Roaming" / "CherryStudio" / "Runtime" / "models" / "pp-ocrv6",
    ]
    for c in candidates:
        if (
            (c / "PP-OCRv6_medium_det.onnx").exists()
            and (c / "PP-OCRv6_medium_rec.onnx").exists()
            and (c / "ppocrv6_dict.txt").exists()
        ):
            return c
    return None


def build_ocr_engine():
    from rapidocr_onnxruntime import RapidOCR

    model_dir = find_ppocrv6_dir()
    if model_dir is None:
        return RapidOCR(), "rapidocr-default"

    det_path = str(model_dir / "PP-OCRv6_medium_det.onnx")
    rec_path = str(model_dir / "PP-OCRv6_medium_rec.onnx")
    dict_path = str(model_dir / "ppocrv6_dict.txt")

    sig = inspect.signature(RapidOCR.__init__)
    params = sig.parameters
    kwargs: dict[str, Any] = {}
    if "det_model_path" in params:
        kwargs["det_model_path"] = det_path
    if "rec_model_path" in params:
        kwargs["rec_model_path"] = rec_path
    if "rec_keys_path" in params:
        kwargs["rec_keys_path"] = dict_path
    elif "rec_char_dict_path" in params:
        kwargs["rec_char_dict_path"] = dict_path
    if "use_cls" in params:
        kwargs["use_cls"] = False
    if "det_use_cuda" in params:
        kwargs["det_use_cuda"] = False
    if "rec_use_cuda" in params:
        kwargs["rec_use_cuda"] = False

    engine = RapidOCR(**kwargs)
    return engine, f"cherrystudio/pp-ocrv6 ({model_dir.name})"


def load_image_array(src: str) -> np.ndarray:
    if src.startswith("http://") or src.startswith("https://"):
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            )
        }
        if "xhscdn.com" in src or "xiaohongshu.com" in src:
            headers["Referer"] = "https://www.xiaohongshu.com/"
        elif "qpic.cn" in src or "weixin.qq.com" in src:
            headers["Referer"] = "https://mp.weixin.qq.com/"
        resp = requests.get(src, headers=headers, timeout=20)
        resp.raise_for_status()
        img = Image.open(io.BytesIO(resp.content)).convert("RGB")
    else:
        img = Image.open(src).convert("RGB")
    return np.asarray(img)


def run_single(engine: Any, model_label: str, src: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    arr = load_image_array(src)
    # RapidOCR expects BGR or RGB numpy array; RGB works cleanly, convert to BGR for OpenCV convention
    bgr = arr[:, :, ::-1].copy()
    result, _elapse = engine(bgr)
    elapsed_ms = int(round((time.perf_counter() - t0) * 1000))

    lines: list[dict[str, Any]] = []
    if result:
        for item in result:
            # item = [box, text, score]
            if len(item) >= 3:
                text = str(item[1]).strip()
                score = float(item[2])
                if text:
                    lines.append({"text": text, "score": round(score, 4)})

    joined = "\n".join(x["text"] for x in lines)
    return {
        "ok": True,
        "source": src,
        "model": model_label,
        "imageSize": [int(arr.shape[1]), int(arr.shape[0])],
        "elapsedMs": elapsed_ms,
        "lineCount": len(lines),
        "charCount": len(joined),
        "text": joined,
        "lines": lines,
    }


def extract_doc_images(doc: dict[str, Any]) -> list[str]:
    urls: list[str] = []
    seen: set[str] = set()

    def push(u: str | None) -> None:
        if not u or not isinstance(u, str):
            return
        if "/api/image-proxy?url=" in u:
            from urllib.parse import parse_qs, urlparse

            parsed = urlparse(u)
            qs = parse_qs(parsed.query)
            if "url" in qs and qs["url"]:
                u = qs["url"][0]
        if u.startswith("http") and u not in seen:
            seen.add(u)
            urls.append(u)

    for b in doc.get("blocks") or []:
        if b.get("type") == "hero_gallery":
            for s in b.get("slides") or []:
                push(s.get("imageUrl"))
        elif b.get("type") == "figure":
            push(b.get("imageUrl"))
    if not urls:
        push(doc.get("coverImageUrl"))
    return urls


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Zero-quota local PP-OCRv6 runner")
    parser.add_argument("--image", help="Local path or HTTP image URL")
    parser.add_argument("--doc-id", help="Document id from server/data/documents.json")
    parser.add_argument("--max-images", type=int, default=2, help="Max images to OCR for --doc-id")
    args = parser.parse_args()

    if not args.image and not args.doc_id:
        parser.error("Provide either --image or --doc-id")

    engine, model_label = build_ocr_engine()

    if args.image:
        out = run_single(engine, model_label, args.image)
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return

    docs = json.loads(DOCS_FILE.read_text(encoding="utf-8"))
    target = next((d for d in docs if d.get("id") == args.doc_id), None)
    if target is None:
        print(json.dumps({"ok": False, "error": f"doc not found: {args.doc_id}"}, ensure_ascii=False))
        sys.exit(1)

    images = extract_doc_images(target)[: max(1, args.max_images)]
    results = []
    for u in images:
        try:
            results.append(run_single(engine, model_label, u))
        except Exception as exc:
            results.append({"ok": False, "source": u, "error": str(exc)})

    print(
        json.dumps(
            {
                "ok": True,
                "docId": target.get("id"),
                "title": target.get("title"),
                "model": model_label,
                "totalImagesFound": len(extract_doc_images(target)),
                "processed": len(results),
                "results": results,
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
