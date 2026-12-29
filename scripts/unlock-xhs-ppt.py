"""
Unlock pure-PPT / multi-image Xiaohongshu posts with ZERO AI quota:
  1. Read fresh image URLs for the target noteIds from server/data/documents.json
     (refresh them right before running via `node scripts/xhs-crawl.mjs --ids ...`)
  2. Download each slide image with Xiaohongshu Referer while signature is fresh
  3. Compress to crisp lightweight WebP (max width 1440px, quality=82)
  4. Run local CherryStudio PP-OCRv6 ONNX model on every slide image
  5. Rebuild document `blocks` as true interleaved layout:
       [author intro paragraph] -> [figure (R2 permanent WebP) + callout (OCR bullets)] x N
  6. Preflight R2 bucket (< 9 GB) and batch-upload WebP files with immutable cache header
  7. Update server/data/r2-media-map.json and atomically write server/data/documents.json

Usage:
  uv run --no-project --with rapidocr-onnxruntime --with pillow --with numpy --with requests \\
    python scripts/unlock-xhs-ppt.py --ids 6b200302000000000602603a,...
"""

from __future__ import annotations

import argparse
import hashlib
import inspect
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DOCS_FILE = ROOT / "server" / "data" / "documents.json"
MEDIA_MAP_FILE = ROOT / "server" / "data" / "r2-media-map.json"
TMP_DIR = ROOT / ".tmp-test" / "ppt-media"
R2_BUCKET = "r2:my-public-assets"
R2_CDN_BASE = "https://img.jackeylove.me"
FREE_TIER_CEILING_BYTES = 9 * 1024 * 1024 * 1024

DEFAULT_TOP10_IDS = [
    "6b200302000000000602603a",  # 25 imgs
    "6ae86ff4000000002c03246b",  # 21 imgs
    "6adf5962000000001402ac5a",  # 16 imgs
    "6a26b7730000000007025cfa",  # 15 imgs
    "6a7ab36d000000002202d7e4",  # 10 imgs
    "6b17f88f000000000c00c9c3",  # 7 imgs
    "6a34f4ae000000001503d43b",  # 7 imgs
    "6ab65c600000000018004f7c",  # 6 imgs
    "6afaed330000000023012a02",  # 6 imgs
    "6a34dff8000000001702c19d",  # 5 imgs
]


def note_id_of(url: str) -> str:
    m = re.search(r"/explore/([0-9a-f]{24})", str(url or ""), re.I)
    return m.group(1).lower() if m else ""


def unwrap_proxy(u: str) -> str:
    if "/api/image-proxy?url=" in u:
        qs = parse_qs(urlparse(u).query)
        if qs.get("url"):
            return qs["url"][0]
    return u


def find_ppocrv6_dir() -> Path | None:
    appdata = os.environ.get("APPDATA", "")
    for c in (
        Path(appdata) / "CherryStudio" / "Runtime" / "models" / "pp-ocrv6",
        Path.home() / "AppData" / "Roaming" / "CherryStudio" / "Runtime" / "models" / "pp-ocrv6",
    ):
        if (c / "PP-OCRv6_medium_det.onnx").exists() and (c / "PP-OCRv6_medium_rec.onnx").exists():
            return c
    return None


def build_ocr():
    from rapidocr_onnxruntime import RapidOCR

    model_dir = find_ppocrv6_dir()
    if model_dir is None:
        return RapidOCR(), "rapidocr-default"
    sig = inspect.signature(RapidOCR.__init__).parameters
    kwargs: dict[str, Any] = {}
    if "det_model_path" in sig:
        kwargs["det_model_path"] = str(model_dir / "PP-OCRv6_medium_det.onnx")
    if "rec_model_path" in sig:
        kwargs["rec_model_path"] = str(model_dir / "PP-OCRv6_medium_rec.onnx")
    if "rec_keys_path" in sig:
        kwargs["rec_keys_path"] = str(model_dir / "ppocrv6_dict.txt")
    elif "rec_char_dict_path" in sig:
        kwargs["rec_char_dict_path"] = str(model_dir / "ppocrv6_dict.txt")
    if "use_cls" in sig:
        kwargs["use_cls"] = False
    if "det_use_cuda" in sig:
        kwargs["det_use_cuda"] = False
    if "rec_use_cuda" in sig:
        kwargs["rec_use_cuda"] = False
    return RapidOCR(**kwargs), "cherrystudio/pp-ocrv6"


def extract_doc_images(doc: dict[str, Any]) -> list[str]:
    urls: list[str] = []
    seen: set[str] = set()
    for b in doc.get("blocks") or []:
        if b.get("type") == "hero_gallery":
            for s in b.get("slides") or []:
                u = unwrap_proxy(str(s.get("imageUrl") or ""))
                if u.startswith("http") and u not in seen:
                    seen.add(u)
                    urls.append(u)
        elif b.get("type") == "figure":
            u = unwrap_proxy(str(b.get("imageUrl") or ""))
            if u.startswith("http") and u not in seen:
                seen.add(u)
                urls.append(u)
    return urls


def clean_ocr_lines(result: Any) -> list[str]:
    if not result:
        return []
    out: list[str] = []
    for item in result:
        if len(item) < 3:
            continue
        txt = re.sub(r"\s+", " ", str(item[1] or "")).strip()
        score = float(item[2])
        if score < 0.65 or len(txt) <= 1:
            continue
        # Skip pure watermark / noise tokens
        if re.fullmatch(r"[\W_]+", txt):
            continue
        out.append(txt)
    return out


def download_and_compress_webp(url: str, out_dir: Path) -> tuple[Path, Image.Image, str]:
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        ),
        "Referer": "https://www.xiaohongshu.com/",
    }
    resp = requests.get(url, headers=headers, timeout=20)
    resp.raise_for_status()
    img = Image.open(io.BytesIO(resp.content)).convert("RGB")
    if img.width > 1440:
        nh = int(round(img.height * (1440.0 / img.width)))
        img = img.resize((1440, nh), Image.Resampling.LANCZOS)
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:20]
    filename = f"ppt-{digest}.webp"
    out_path = out_dir / filename
    img.save(out_path, format="WEBP", quality=82, method=4)
    return out_path, img, f"{R2_CDN_BASE}/folio/media/{filename}"


def check_r2_room(add_bytes: int) -> int:
    raw = subprocess.check_output(["rclone", "size", R2_BUCKET, "--json"], text=True, timeout=30)
    data = json.loads(raw)
    cur = int(data.get("bytes") or 0)
    if cur + add_bytes >= FREE_TIER_CEILING_BYTES:
        raise RuntimeError(f"R2 bucket projected size exceeds 9 GB ceiling ({(cur + add_bytes)/1e9:.2f} GB)")
    return cur


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser()
    parser.add_argument("--ids", help="Comma-separated 24-hex Xiaohongshu noteIds")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    target_ids = [s.strip().lower() for s in args.ids.split(",") if s.strip()] if args.ids else DEFAULT_TOP10_IDS
    target_set = set(target_ids)

    docs = json.loads(DOCS_FILE.read_text(encoding="utf-8"))
    selected = [d for d in docs if note_id_of(d.get("originalUrl", "")) in target_set]
    print(f"Target notes found in documents.json: {len(selected)} / {len(target_ids)}")
    if args.dry_run:
        for d in selected:
            print(f"  {note_id_of(d['originalUrl'])} | imgs={len(extract_doc_images(d))} | {d['title']}")
        return

    engine, model_label = build_ocr()
    print(f"Loaded OCR engine: {model_label}")

    shutil.rmtree(TMP_DIR, ignore_errors=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)

    media_map: dict[str, str] = {}
    if MEDIA_MAP_FILE.exists():
        try:
            media_map = json.loads(MEDIA_MAP_FILE.read_text(encoding="utf-8")) or {}
        except Exception:
            media_map = {}

    total_imgs_ok = 0
    total_imgs_fail = 0
    total_bytes = 0
    total_ocr_chars = 0
    unlocked_docs = 0
    doc_summaries: list[dict[str, Any]] = []

    try:
        for doc in selected:
            nid = note_id_of(doc.get("originalUrl", ""))
            urls = extract_doc_images(doc)
            if not urls:
                continue

            orig_paras = [
                b for b in (doc.get("blocks") or [])
                if b.get("type") == "paragraph" and len(str(b.get("text") or "").strip()) >= 4
            ]
            new_blocks: list[dict[str, Any]] = []
            for p in orig_paras:
                new_blocks.append(p)

            cover_cdn = ""
            doc_ok = 0
            doc_fail = 0
            doc_chars = 0
            tldr_candidates: list[str] = []

            for i, u in enumerate(urls, start=1):
                try:
                    out_path, img, cdn_url = download_and_compress_webp(u, TMP_DIR)
                    bgr = np.asarray(img)[:, :, ::-1].copy()
                    ocr_res, _ = engine(bgr)
                    lines = clean_ocr_lines(ocr_res)
                    media_map[u] = cdn_url
                    total_bytes += out_path.stat().st_size
                    if not cover_cdn:
                        cover_cdn = cdn_url

                    ratio = round(img.width / max(1, img.height), 3)
                    new_blocks.append({
                        "id": f"ppt-fig-{nid[:6]}-{i}",
                        "type": "figure",
                        "imageUrl": cdn_url,
                        "caption": f"第 {i}/{len(urls)} 页",
                        "aspectRatio": ratio,
                    })
                    if lines:
                        doc_chars += sum(len(x) for x in lines)
                        new_blocks.append({
                            "id": f"ppt-ocr-{nid[:6]}-{i}",
                            "type": "callout",
                            "title": f"第 {i} 页 · 画面文字要点（本地 PP-OCRv6）",
                            "items": lines[:24],
                        })
                        if len(tldr_candidates) < 3:
                            tldr_candidates.append(lines[0][:120])
                    doc_ok += 1
                    total_imgs_ok += 1
                except Exception as exc:
                    doc_fail += 1
                    total_imgs_fail += 1
                    print(f"  [fail] {nid} slide {i}/{len(urls)}: {exc}")

            if doc_ok > 0:
                doc["coverImageUrl"] = cover_cdn or doc.get("coverImageUrl")
                doc["blocks"] = new_blocks
                if tldr_candidates:
                    doc["tldr"] = tldr_candidates
                tags = list(doc.get("tags") or [])
                if "已本地OCR" not in tags:
                    tags.append("已本地OCR")
                doc["tags"] = tags
                unlocked_docs += 1
                total_ocr_chars += doc_chars

            doc_summaries.append({
                "noteId": nid,
                "title": doc.get("title"),
                "slidesTotal": len(urls),
                "slidesOk": doc_ok,
                "slidesFail": doc_fail,
                "ocrChars": doc_chars,
            })
            print(f"Processed {nid}: {doc_ok}/{len(urls)} slides OK, {doc_chars} OCR chars | {doc.get('title')}")

        # Preflight & upload to R2
        if total_imgs_ok > 0:
            cur_bytes = check_r2_room(total_bytes)
            print(f"Uploading {total_imgs_ok} WebP slides ({total_bytes/1024/1024:.2f} MB) to R2...")
            subprocess.check_call([
                "rclone", "copy", str(TMP_DIR), f"{R2_BUCKET}/folio/media",
                "--transfers", "8",
                "--header-upload", "Cache-Control: public, max-age=31536000, immutable",
            ], timeout=300)
            MEDIA_MAP_FILE.write_text(json.dumps(media_map, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp_docs = DOCS_FILE.with_suffix(".json.tmp-ppt")
            tmp_docs.write_text(json.dumps(docs, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp_docs.replace(DOCS_FILE)
            bucket_mb = round((cur_bytes + total_bytes) / (1024 * 1024), 1)
        else:
            bucket_mb = None

        print(json.dumps({
            "ok": unlocked_docs > 0,
            "unlockedDocs": unlocked_docs,
            "totalImgsOk": total_imgs_ok,
            "totalImgsFail": total_imgs_fail,
            "totalWebpMB": round(total_bytes / (1024 * 1024), 2),
            "totalOcrChars": total_ocr_chars,
            "bucketUsedMB": bucket_mb,
            "summaries": doc_summaries,
        }, ensure_ascii=False, indent=2))
    finally:
        shutil.rmtree(TMP_DIR, ignore_errors=True)


if __name__ == "__main__":
    main()
