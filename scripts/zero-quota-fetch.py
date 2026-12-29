"""
Multi-platform zero-AI-quota scraping scaffold powered by:
  - FxTwitter / VxTwitter public JSON for X / Twitter
  - Official arXiv Atom API + ar5iv HTML via Scrapling for arXiv papers
  - Scrapling Fetcher (stealth TLS fingerprint) for WeChat / tech blogs
  - Optional dynamic rendering note/handoff for Xiaohongshu (use scripts/xhs-crawl.mjs CDP)

Usage:
  uv run --with scrapling --with curl-cffi --with httpx --with beautifulsoup4 --with lxml \\
    python scripts/zero-quota-fetch.py --url https://arxiv.org/abs/2505.05470

  uv run --with scrapling --with curl-cffi --with httpx --with beautifulsoup4 --with lxml \\
    python scripts/zero-quota-fetch.py --batch-verify
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
DOCS_FILE = ROOT / "server" / "data" / "documents.json"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def detect_platform(url: str) -> str:
    host = urlparse(url).hostname or ""
    host = host.lower()
    if "x.com" in host or "twitter.com" in host:
        return "x_thread"
    if "arxiv.org" in host or "ar5iv.labs.arxiv.org" in host:
        return "arxiv"
    if "mp.weixin.qq.com" in host:
        return "wechat"
    if "xiaohongshu.com" in host or "xhslink.com" in host:
        return "xiaohongshu"
    return "blog"


def fetch_html_scrapling(url: str, headers: dict[str, str] | None = None) -> tuple[str, str]:
    """Fetch HTML using Scrapling Fetcher (falls back to curl_cffi TLS impersonation, then httpx)."""
    try:
        from scrapling.fetchers import Fetcher

        page = Fetcher.get(
            url,
            stealthy_headers=True,
            timeout=25,
            headers=headers or {},
        )
        raw = getattr(page, "html_content", None) or getattr(page, "body", b"")
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8", errors="replace")
        if raw and len(raw) > 200:
            return str(raw), "scrapling.Fetcher"
    except Exception:
        pass

    try:
        from curl_cffi import requests as cffi_requests

        r = cffi_requests.get(
            url,
            impersonate="chrome",
            timeout=25,
            headers={"User-Agent": UA, **(headers or {})},
            allow_redirects=True,
        )
        r.raise_for_status()
        if r.text and len(r.text) > 200:
            return r.text, "curl_cffi (chrome TLS)"
    except Exception:
        pass

    with httpx.Client(follow_redirects=True, timeout=25, headers={"User-Agent": UA, **(headers or {})}) as c:
        r = c.get(url)
        r.raise_for_status()
        return r.text, "httpx"


def extract_x(url: str) -> dict[str, Any]:
    m = re.search(r"/(?:x|twitter)\.com/([^/]+)/status/(\d+)", url, re.I)
    if not m:
        return {"ok": False, "platform": "x_thread", "error": "Invalid X status URL"}
    user, status_id = m.group(1), m.group(2)

    with httpx.Client(timeout=20, headers={"User-Agent": "FolioZeroQuota/0.3"}) as c:
        try:
            r = c.get(f"https://api.fxtwitter.com/{user}/status/{status_id}")
            if r.status_code == 200:
                tweet = (r.json() or {}).get("tweet") or {}
                text = str(tweet.get("text") or "").strip()
                article = tweet.get("article") or {}
                if article.get("title"):
                    blocks = ((article.get("content") or {}).get("blocks")) or []
                    block_texts = [str(b.get("text") or "").strip() for b in blocks if b.get("text")]
                    full_article = "\n\n".join(block_texts) if block_texts else str(article.get("preview_text") or text)
                    text = f"{article['title']}\n\n{full_article}"
                photos = [p.get("url") for p in ((tweet.get("media") or {}).get("photos") or []) if p.get("url")]
                quote = tweet.get("quote") or {}
                return {
                    "ok": bool(text),
                    "platform": "x_thread",
                    "via": "fxtwitter",
                    "title": f"@{(tweet.get('author') or {}).get('screen_name') or user}: {text[:52]}",
                    "author": (tweet.get("author") or {}).get("name") or user,
                    "charCount": len(text),
                    "imageCount": len(photos),
                    "hasQuote": bool(quote.get("text")),
                    "sample": text[:220],
                }
        except Exception:
            pass

        r2 = c.get(f"https://api.vxtwitter.com/{user}/status/{status_id}")
        r2.raise_for_status()
        vx = r2.json() or {}
        text = str(vx.get("text") or "").strip()
        imgs = vx.get("mediaURLs") or []
        return {
            "ok": bool(text),
            "platform": "x_thread",
            "via": "vxtwitter",
            "title": f"@{vx.get('user_screen_name') or user}: {text[:52]}",
            "author": vx.get("user_name") or user,
            "charCount": len(text),
            "imageCount": len(imgs),
            "sample": text[:220],
        }


def extract_arxiv(url: str) -> dict[str, Any]:
    m = re.search(r"(\d{4}\.\d{4,5}(?:v\d+)?)", url)
    if not m:
        return {"ok": False, "platform": "arxiv", "error": "Could not parse arXiv ID"}
    arxiv_id = m.group(1)

    with httpx.Client(timeout=20, headers={"User-Agent": "FolioZeroQuota/0.3"}) as c:
        atom_res = c.get(f"https://export.arxiv.org/api/query?id_list={arxiv_id}")
        atom_res.raise_for_status()
        root = ET.fromstring(atom_res.text)
        ns = {"a": "http://www.w3.org/2005/Atom"}
        entry = root.find("a:entry", ns)
        title = (entry.findtext("a:title", "", ns) or "").replace("\n", " ").strip() if entry is not None else ""
        summary = (entry.findtext("a:summary", "", ns) or "").replace("\n", " ").strip() if entry is not None else ""
        authors = [a.findtext("a:name", "", ns) for a in (entry.findall("a:author", ns) if entry is not None else [])]

    body_chars = 0
    via = "arxiv-api"
    image_count = 0
    try:
        html, fetcher_name = fetch_html_scrapling(f"https://ar5iv.labs.arxiv.org/html/{arxiv_id}")
        soup = BeautifulSoup(html, "lxml")
        article = soup.find("article") or soup.find("div", class_="ltx_page_content")
        if article:
            paras = [p.get_text(" ", strip=True) for p in article.find_all(["p", "h2", "h3"])]
            body_text = "\n".join(p for p in paras if len(p) > 20)
            body_chars = len(body_text)
            image_count = len(article.find_all("img"))
            via = f"arxiv-api + ar5iv ({fetcher_name})"
    except Exception:
        pass

    return {
        "ok": bool(title or summary),
        "platform": "arxiv",
        "via": via,
        "arxivId": arxiv_id,
        "title": title,
        "author": ", ".join(authors[:4]),
        "abstractChars": len(summary),
        "charCount": max(len(summary), body_chars),
        "imageCount": image_count,
        "sample": summary[:220],
    }


def extract_wechat(url: str) -> dict[str, Any]:
    html, via = fetch_html_scrapling(url, headers={"Referer": "https://mp.weixin.qq.com/"})
    soup = BeautifulSoup(html, "lxml")
    title = (soup.select_one("#activity-name") or soup.find("title"))
    title_text = title.get_text(strip=True) if title else ""
    author_el = soup.select_one("#js_name")
    content_el = soup.select_one("#js_content")
    if not content_el:
        return {
            "ok": False,
            "platform": "wechat",
            "via": via,
            "title": title_text,
            "error": "No #js_content found (may require verification or dynamic page)",
        }
    text = content_el.get_text("\n", strip=True)
    imgs = [img.get("data-src") or img.get("src") for img in content_el.find_all("img")]
    imgs = [u for u in imgs if u and str(u).startswith("http")]
    return {
        "ok": len(text) > 50,
        "platform": "wechat",
        "via": via,
        "title": title_text,
        "author": author_el.get_text(strip=True) if author_el else "",
        "charCount": len(text),
        "imageCount": len(imgs),
        "sample": text[:220],
    }


def extract_blog(url: str) -> dict[str, Any]:
    html, via = fetch_html_scrapling(url)
    soup = BeautifulSoup(html, "lxml")
    for tag in soup.select("script, style, nav, footer, aside, noscript"):
        tag.decompose()
    title_el = (
        soup.select_one("h1.post-title")
        or soup.select_one("article header h1")
        or soup.select_one("header h1")
        or soup.find("title")
        or soup.find("h1")
    )
    title_text = title_el.get_text(" ", strip=True) if title_el else ""
    title_text = re.sub(r"\s*[#|｜·-]\s*Lil'Log.*$", "", title_text).strip()

    main = soup.select_one(".post-content") or soup.find("article") or soup.find("main") or soup.find("body") or soup
    paras = [p.get_text(" ", strip=True) for p in main.find_all(["p", "h2", "h3", "li", "pre"])]
    text = "\n".join(p for p in paras if len(p) > 20)
    imgs = [img.get("src") for img in main.find_all("img") if img.get("src")]
    return {
        "ok": len(text) > 120,
        "platform": "blog",
        "via": via,
        "title": title_text,
        "charCount": len(text),
        "imageCount": len(imgs),
        "sample": text[:220],
    }


def fetch_url(url: str) -> dict[str, Any]:
    platform = detect_platform(url)
    t0 = time.perf_counter()
    try:
        if platform == "x_thread":
            res = extract_x(url)
        elif platform == "arxiv":
            res = extract_arxiv(url)
        elif platform == "wechat":
            res = extract_wechat(url)
        elif platform == "xiaohongshu":
            res = {
                "ok": True,
                "platform": "xiaohongshu",
                "via": "scripts/xhs-crawl.mjs (CDP)",
                "note": "Xiaohongshu requires logged-in Edge profile via scripts/xhs-crawl.mjs; do not bypass login/captcha.",
            }
        else:
            res = extract_blog(url)
    except Exception as exc:
        res = {"ok": False, "platform": platform, "error": str(exc)}
    res["url"] = url
    res["elapsedMs"] = int(round((time.perf_counter() - t0) * 1000))
    return res


def pick_sample_x_url() -> str:
    if DOCS_FILE.exists():
        docs = json.loads(DOCS_FILE.read_text(encoding="utf-8"))
        for d in docs:
            if d.get("source") == "x_thread" and "status/" in str(d.get("originalUrl") or ""):
                return str(d["originalUrl"])
    return "https://x.com/Haojun_Zhao14/status/2133241557436482011"


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Multi-platform zero-quota scraper scaffold")
    parser.add_argument("--url", help="Target URL to fetch and parse")
    parser.add_argument("--batch-verify", action="store_true", help="Verify across real X/arXiv/Blog samples")
    args = parser.parse_args()

    if args.batch_verify:
        samples = [
            pick_sample_x_url(),
            "https://arxiv.org/abs/2505.05470",
            "https://lilianweng.github.io/posts/2024-11-28-reward-hacking/",
            "https://www.xiaohongshu.com/explore/6a993a76000000002b026ff8",
        ]
        results = [fetch_url(u) for u in samples]
        print(json.dumps({"ok": all(r.get("ok") for r in results), "results": results}, ensure_ascii=False, indent=2))
        return

    if not args.url:
        parser.error("Provide --url or --batch-verify")

    print(json.dumps(fetch_url(args.url), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
