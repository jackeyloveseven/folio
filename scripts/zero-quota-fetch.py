"""
Multi-platform zero-AI-quota scraping & editorial AST scaffold.

Outputs Folio Unified Block AST (`heading`, `paragraph`, `quote`, `code`,
`formula`, `figure`, `key_table`, `callout`, `thread_step`) + automatic
editorial quality scorer (`evaluate_editorial_quality`, 0-100).

Platforms:
  - x_thread   : FxTwitter -> VxTwitter fallback (full X Article blocks + media_entities + quote + parent chain)
  - arxiv      : Official Atom API + ar5iv HTML via curl_cffi (heading/paragraph/formula/figure/key_table)
  - wechat     : curl_cffi Chrome TLS (activity-name / js_name / js_content + data-src images)
  - blog       : curl_cffi Chrome TLS (TOC removal + heading/paragraph/quote/code/figure/key_table)
  - xiaohongshu: Logged-in Edge CDP handoff (`scripts/xhs-crawl.mjs`) + local PP-OCRv6 (`scripts/unlock-xhs-ppt.py`)

Usage:
  npm run zero-fetch -- --url https://arxiv.org/abs/2505.05470
  npm run zero-fetch -- --batch-verify
  npm run zero-fetch -- --url <url> --out .tmp-test/doc.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Tag

ROOT = Path(__file__).resolve().parent.parent
DOCS_FILE = ROOT / "server" / "data" / "documents.json"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

DANGLING_END_RE = re.compile(r"[；;：:，,、]\s*$")
NOISE_PHRASES = ("Show more", "展开全文", "Table of Contents", "点击关注", "一键三连")


def detect_platform(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    if "x.com" in host or "twitter.com" in host:
        return "x_thread"
    if "arxiv.org" in host or "ar5iv.labs.arxiv.org" in host:
        return "arxiv"
    if "mp.weixin.qq.com" in host:
        return "wechat"
    if "xiaohongshu.com" in host or "xhslink.com" in host:
        return "xiaohongshu"
    return "blog"


def make_id(prefix: str, seed: str, idx: int) -> str:
    h = hashlib.sha1(f"{seed}:{idx}".encode("utf-8")).hexdigest()[:8]
    return f"{prefix}-{idx}-{h}"


def clean_text(text: str) -> str:
    text = str(text or "").replace("\xa0", " ").replace("\u200b", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Remove trailing heading anchor symbols like " #" or " ¶"
    text = re.sub(r"\s*[#¶]\s*$", "", text)
    return text.strip()


def normalize_url(raw: str | None, base_url: str) -> str:
    if not raw:
        return ""
    u = str(raw).strip()
    if u.startswith("data:") or u.startswith("javascript:"):
        return ""
    if u.startswith("//"):
        return "https:" + u
    if u.startswith("http://") or u.startswith("https://"):
        return u
    return urljoin(base_url, u)


def derive_tldr(blocks: list[dict[str, Any]], fallback: str = "") -> list[str]:
    out: list[str] = []
    for b in blocks:
        if len(out) >= 3:
            break
        if b.get("type") == "paragraph":
            t = clean_text(b.get("text", ""))
            if 36 <= len(t) <= 220 and not DANGLING_END_RE.search(t):
                # Take first clean sentence
                m = re.split(r"(?<=[。！？.!?])\s+", t)
                sent = (m[0] if m else t).strip()
                if len(sent) >= 24 and sent not in out:
                    out.append(sent[:180])
    if not out and fallback:
        out.append(clean_text(fallback)[:180])
    return out[:3]


def evaluate_editorial_quality(doc: dict[str, Any]) -> dict[str, Any]:
    """Score a Folio Unified Block AST document on a 0-100 editorial rubric."""
    score = 0
    issues: list[str] = []

    title = clean_text(doc.get("title", ""))
    blocks = doc.get("blocks") or []
    subtitle = clean_text(doc.get("subtitle", ""))
    tldr = doc.get("tldr") or []

    # 1. Title cleanliness (15 pts)
    if title and len(title) >= 4 and not re.search(r"^(Background|Contents|Home|Untitled)\b", title, re.I) and not title.endswith("#"):
        score += 15
    else:
        issues.append(f"title_issue:{title[:32]}")

    # 2. Content volume & AST structural richness (25 pts)
    types = {b.get("type") for b in blocks}
    text_blocks = [b for b in blocks if b.get("type") in ("paragraph", "thread_step", "bilingual", "quote")]
    total_chars = sum(len(str(b.get("text") or b.get("zh") or b.get("en") or "")) for b in text_blocks)
    if total_chars >= 600:
        score += 12
    elif total_chars >= 150:
        score += 8
        issues.append(f"short_body:{total_chars}")
    else:
        issues.append(f"very_short_body:{total_chars}")

    rich_count = len(types & {"heading", "figure", "formula", "code", "key_table", "quote", "callout", "thread_step"})
    if rich_count >= 2:
        score += 13
    elif rich_count == 1:
        score += 9
        issues.append("low_ast_variety")
    else:
        issues.append("flat_text_only")

    # 3. Zero noise (15 pts)
    all_text = "\n".join(str(b.get("text") or "") for b in blocks)
    found_noise = [p for p in NOISE_PHRASES if p.lower() in all_text.lower()]
    if not found_noise:
        score += 15
    else:
        issues.append(f"noise:{','.join(found_noise)}")

    # 4. Complete ending, no dangling punctuation (15 pts)
    last_text = ""
    for b in reversed(blocks):
        if b.get("type") in ("paragraph", "thread_step", "quote"):
            last_text = clean_text(b.get("text", ""))
            if last_text:
                break
    if last_text and not DANGLING_END_RE.search(last_text):
        score += 15
    elif not last_text:
        issues.append("empty_ending")
    else:
        issues.append(f"dangling_end:{last_text[-24:]}")

    # 5. All image URLs valid & absolute (15 pts)
    img_urls = []
    if doc.get("coverImageUrl"):
        img_urls.append(str(doc["coverImageUrl"]))
    for b in blocks:
        if b.get("type") == "figure" and b.get("imageUrl"):
            img_urls.append(str(b["imageUrl"]))
    bad_imgs = [u for u in img_urls if not (u.startswith("http://") or u.startswith("https://"))]
    if not bad_imgs:
        score += 15
    else:
        issues.append(f"relative_or_bad_imgs:{len(bad_imgs)}")

    # 6. Metadata completeness (15 pts)
    if subtitle and len(subtitle) >= 10:
        score += 8
    else:
        issues.append("missing_subtitle")
    if isinstance(tldr, list) and len(tldr) >= 1:
        score += 7
    else:
        issues.append("missing_tldr")

    return {
        "score": score,
        "pass": score >= 90,
        "blockTypes": sorted(t for t in types if t),
        "blockCount": len(blocks),
        "charCount": total_chars,
        "imageCount": len([b for b in blocks if b.get("type") == "figure"]),
        "formulaCount": len([b for b in blocks if b.get("type") == "formula"]),
        "codeCount": len([b for b in blocks if b.get("type") == "code"]),
        "tableCount": len([b for b in blocks if b.get("type") == "key_table"]),
        "issues": issues,
    }


def fetch_html_stealth(url: str, headers: dict[str, str] | None = None) -> tuple[str, str]:
    """Fetch HTML using Scrapling Fetcher -> curl_cffi (Chrome TLS) -> httpx fallback."""
    try:
        from scrapling.fetchers import Fetcher

        page = Fetcher.get(url, stealthy_headers=True, timeout=25, headers=headers or {})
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


def _build_entity_media_map(article: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], dict[str, str]]:
    media_by_id: dict[str, str] = {}
    for m in article.get("media_entities") or []:
        mid = str(m.get("media_id") or m.get("id") or "")
        info = m.get("media_info") or {}
        u = info.get("original_img_url") or m.get("media_url_https") or m.get("url") or ""
        if mid and u:
            media_by_id[mid] = str(u)

    entity_map: dict[str, dict[str, Any]] = {}
    raw_em = ((article.get("content") or {}).get("entityMap")) or article.get("entityMap") or []
    if isinstance(raw_em, list):
        for entry in raw_em:
            if isinstance(entry, dict) and "key" in entry and "value" in entry:
                entity_map[str(entry["key"])] = entry["value"]
    elif isinstance(raw_em, dict):
        for k, v in raw_em.items():
            entity_map[str(k)] = v
    return entity_map, media_by_id


def _clean_tweet_text(text: str) -> str:
    text = re.sub(r"https?://t\.co/[A-Za-z0-9_]+\s*$", "", str(text or ""))
    text = re.sub(r"\bShow more\s*$", "", text, flags=re.I)
    return clean_text(text)


def extract_x(url: str) -> dict[str, Any]:
    m = re.search(r"/(?:x|twitter)\.com/([^/]+)/status/(\d+)", url, re.I)
    if not m:
        return {"ok": False, "platform": "x_thread", "error": "Invalid X status URL"}
    user, status_id = m.group(1), m.group(2)

    tweet: dict[str, Any] = {}
    via = "fxtwitter"
    with httpx.Client(timeout=20, headers={"User-Agent": "FolioZeroQuota/0.3"}) as c:
        try:
            r = c.get(f"https://api.fxtwitter.com/{user}/status/{status_id}")
            if r.status_code == 200:
                tweet = (r.json() or {}).get("tweet") or {}
        except Exception:
            tweet = {}

        if not tweet:
            r2 = c.get(f"https://api.vxtwitter.com/{user}/status/{status_id}")
            r2.raise_for_status()
            vx = r2.json() or {}
            via = "vxtwitter"
            tweet = {
                "id": status_id,
                "text": vx.get("text") or "",
                "created_at": vx.get("date") or "",
                "author": {"name": vx.get("user_name") or user, "screen_name": vx.get("user_screen_name") or user},
                "media": {"photos": [{"url": u} for u in (vx.get("mediaURLs") or [])]},
            }

        # Collect parent chain (FxTwitter can traverse UP via replying_to_status)
        chain = [tweet]
        seen = {str(tweet.get("id") or status_id)}
        curr = tweet
        for _ in range(8):
            pid = curr.get("replying_to_status")
            rto = str(curr.get("replying_to") or "").lower()
            if not pid or (rto and rto != user.lower()) or str(pid) in seen:
                break
            seen.add(str(pid))
            try:
                pr = c.get(f"https://api.fxtwitter.com/{user}/status/{pid}")
                if pr.status_code != 200:
                    break
                pt = (pr.json() or {}).get("tweet") or {}
                if not pt.get("text"):
                    break
                chain.insert(0, pt)
                curr = pt
            except Exception:
                break

    author = (tweet.get("author") or {}).get("name") or user
    screen_name = (tweet.get("author") or {}).get("screen_name") or user
    blocks: list[dict[str, Any]] = []
    cover_url = ""
    title = ""
    article = tweet.get("article") or {}

    if article.get("title"):
        title = clean_text(article["title"])
        cover_info = ((article.get("cover_media") or {}).get("media_info")) or {}
        if cover_info.get("original_img_url"):
            cover_url = str(cover_info["original_img_url"])
        entity_map, media_by_id = _build_entity_media_map(article)
        raw_blocks = ((article.get("content") or {}).get("blocks")) or []
        list_buf: list[str] = []

        def flush_list() -> None:
            nonlocal list_buf
            if list_buf:
                blocks.append({
                    "id": make_id("x-call", status_id, len(blocks)),
                    "type": "callout",
                    "title": "要点",
                    "items": list_buf[:],
                })
                list_buf = []

        for idx, rb in enumerate(raw_blocks):
            btype = str(rb.get("type") or "unstyled")
            txt = clean_text(rb.get("text") or "")
            if btype in ("unordered-list-item", "ordered-list-item"):
                if txt:
                    list_buf.append(txt)
                continue
            flush_list()
            if btype == "atomic":
                for er in rb.get("entityRanges") or []:
                    ev = entity_map.get(str(er.get("key"))) or {}
                    ev_data = ev.get("data") or {}
                    ev_type = str(ev.get("type") or "").upper()
                    if ev_type == "MEDIA" or ev_data.get("mediaItems"):
                        for mi in ev_data.get("mediaItems") or []:
                            mid = str(mi.get("mediaId") or mi.get("media_id") or "")
                            img_u = media_by_id.get(mid) or ""
                            if img_u:
                                if not cover_url:
                                    cover_url = img_u
                                blocks.append({
                                    "id": make_id("x-fig", status_id, len(blocks)),
                                    "type": "figure",
                                    "imageUrl": img_u,
                                    "caption": clean_text(mi.get("caption") or f"图 {len([b for b in blocks if b['type']=='figure'])+1}"),
                                })
                    elif ev_type == "MARKDOWN" and ev_data.get("markdown"):
                        md = str(ev_data["markdown"]).strip()
                        if md.startswith("```"):
                            lines = md.splitlines()
                            lang = lines[0].replace("```", "").strip() or "text"
                            code_body = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
                            blocks.append({
                                "id": make_id("x-code", status_id, len(blocks)),
                                "type": "code",
                                "language": lang,
                                "code": code_body,
                            })
                        elif md:
                            blocks.append({
                                "id": make_id("x-p", status_id, len(blocks)),
                                "type": "paragraph",
                                "text": clean_text(md),
                            })
                continue
            if not txt:
                continue
            if btype == "header-one" or btype == "header-two":
                blocks.append({"id": make_id("x-h2", status_id, len(blocks)), "type": "heading", "level": 2, "text": txt})
            elif btype == "header-three":
                blocks.append({"id": make_id("x-h3", status_id, len(blocks)), "type": "heading", "level": 3, "text": txt})
            elif btype == "blockquote":
                blocks.append({"id": make_id("x-q", status_id, len(blocks)), "type": "quote", "text": txt})
            elif btype == "code-block":
                blocks.append({"id": make_id("x-code", status_id, len(blocks)), "type": "code", "language": "text", "code": str(rb.get("text") or "")})
            else:
                blocks.append({"id": make_id("x-p", status_id, len(blocks)), "type": "paragraph", "text": txt})
        flush_list()
    else:
        for i, item in enumerate(chain):
            txt = _clean_tweet_text(item.get("text") or "")
            if txt:
                blocks.append({
                    "id": make_id("x-step", status_id, len(blocks)),
                    "type": "thread_step",
                    "index": i + 1,
                    "total": len(chain),
                    "text": txt,
                    "timestamp": str(item.get("created_at") or ""),
                })
            for p in ((item.get("media") or {}).get("photos")) or []:
                pu = p.get("url")
                if pu:
                    if not cover_url:
                        cover_url = pu
                    blocks.append({
                        "id": make_id("x-fig", status_id, len(blocks)),
                        "type": "figure",
                        "imageUrl": pu,
                        "caption": f"推文配图 {i+1}",
                    })
            quote = item.get("quote") or {}
            if quote.get("text"):
                q_author = ((quote.get("author") or {}).get("screen_name")) or ""
                blocks.append({
                    "id": make_id("x-qt", status_id, len(blocks)),
                    "type": "quote",
                    "text": _clean_tweet_text(quote["text"]),
                    "attribution": f"@{q_author}" if q_author else "引用推文",
                })
        first_line = _clean_tweet_text(chain[0].get("text") or "").splitlines()[0] if chain else ""
        title = f"@{screen_name}: {first_line[:60]}" if first_line else f"@{screen_name} 推文"

    # Trim trailing dangling punctuation on last paragraph if it's purely a truncated opener note
    subtitle = clean_text((article.get("preview_text") or "") if article else f"@{screen_name} · X 推文精排")
    if not subtitle:
        subtitle = f"@{screen_name} · X Article"
    doc = {
        "source": "x_thread",
        "via": via,
        "originalUrl": url,
        "title": title,
        "subtitle": subtitle[:180],
        "author": author,
        "coverImageUrl": cover_url or None,
        "tldr": derive_tldr(blocks, subtitle),
        "blocks": blocks,
    }
    if re.search(r"🧵\s*1\s*/\s*([2-9]|\d{2,})", json.dumps(chain, ensure_ascii=False)) and len(chain) == 1:
        doc["warning"] = "partial_thread_1_of_N (FxTwitter can only traverse upward via replying_to_status; use logged-in browser plugin for downward replies)"
    return doc


def _extract_equation_latex(node: Tag) -> str:
    math_el = node.find("math")
    if math_el and math_el.get("alttext"):
        return clean_text(str(math_el.get("alttext")))
    ann = node.find("annotation", attrs={"encoding": re.compile("tex", re.I)})
    if ann:
        return clean_text(ann.get_text(" ", strip=True))
    return clean_text(node.get_text(" ", strip=True))


def _parse_html_table(tbl: Tag) -> dict[str, Any] | None:
    rows_raw = tbl.find_all("tr")
    if len(rows_raw) < 2:
        return None
    matrix = []
    for tr in rows_raw[:12]:
        cells = [clean_text(c.get_text(" ", strip=True)) for c in tr.find_all(["th", "td"])]
        if any(cells):
            matrix.append(cells)
    if len(matrix) < 2:
        return None
    headers = matrix[0]
    width = len(headers)
    norm_rows = [r[:width] + [""] * max(0, width - len(r)) for r in matrix[1:10]]
    return {"type": "key_table", "headers": headers, "rows": norm_rows}


def _drop_trailing_dangling_paragraphs(blocks: list[dict[str, Any]]) -> None:
    """Remove trailing lead-in paragraph ending in ':' / '；' when no formula/content follows."""
    while blocks and blocks[-1].get("type") == "paragraph":
        txt = clean_text(blocks[-1].get("text", ""))
        if DANGLING_END_RE.search(txt) and len(txt) < 220:
            blocks.pop()
        else:
            break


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
        title = clean_text(entry.findtext("a:title", "", ns)) if entry is not None else f"arXiv:{arxiv_id}"
        summary = clean_text(entry.findtext("a:summary", "", ns)) if entry is not None else ""
        authors = [clean_text(a.findtext("a:name", "", ns)) for a in (entry.findall("a:author", ns) if entry is not None else [])]

    blocks: list[dict[str, Any]] = []
    if summary:
        blocks.append({
            "id": make_id("ax-abs-h", arxiv_id, 0),
            "type": "heading",
            "level": 2,
            "text": "Abstract",
        })
        blocks.append({
            "id": make_id("ax-abs", arxiv_id, 1),
            "type": "paragraph",
            "text": summary,
        })

    via = "arxiv-api"
    cover_url = ""
    ar5iv_url = f"https://ar5iv.labs.arxiv.org/html/{arxiv_id}"
    try:
        html, fetcher_name = fetch_html_stealth(ar5iv_url)
        soup = BeautifulSoup(html, "lxml")
        article = soup.find("article") or soup.find("div", class_="ltx_page_content")
        if article:
            via = f"arxiv-api + ar5iv ({fetcher_name})"
            # Walk sections cleanly, stop at References / Bibliography / Acknowledgements
            for el in article.find_all(["h2", "h3", "p", "table", "figure"], recursive=True):
                # Skip elements nested inside figure/table/references
                if el.find_parent(["figure"]) and el.name != "figure":
                    continue
                if el.find_parent(lambda tag: bool(set(tag.get("class") or []) & {"ltx_bibliography", "ltx_abstract", "ltx_authors"})):
                    continue
                if el.name in ("h2", "h3"):
                    ht = clean_text(el.get_text(" ", strip=True))
                    if re.search(r"^(References|Bibliography|Acknowledgements?|Impact Statement)\b", ht, re.I):
                        break
                    if ht:
                        blocks.append({
                            "id": make_id("ax-h", arxiv_id, len(blocks)),
                            "type": "heading",
                            "level": 2 if el.name == "h2" else 3,
                            "text": ht,
                        })
                elif el.name == "figure":
                    classes = " ".join(el.get("class") or [])
                    if "ltx_table" in classes:
                        tbl = el.find("table")
                        if tbl:
                            parsed = _parse_html_table(tbl)
                            if parsed:
                                blocks.append({"id": make_id("ax-tbl", arxiv_id, len(blocks)), **parsed})
                    elif "ltx_figure" in classes:
                        img = el.find("img")
                        cap_el = el.find("figcaption")
                        if img and img.get("src"):
                            iu = normalize_url(str(img.get("src")), ar5iv_url)
                            if iu:
                                if not cover_url:
                                    cover_url = iu
                                blocks.append({
                                    "id": make_id("ax-fig", arxiv_id, len(blocks)),
                                    "type": "figure",
                                    "imageUrl": iu,
                                    "caption": clean_text(cap_el.get_text(" ", strip=True) if cap_el else "论文插图"),
                                })
                elif el.name == "table":
                    classes = " ".join(el.get("class") or [])
                    if "ltx_equation" in classes or "ltx_eqn_table" in classes:
                        latex = _extract_equation_latex(el)
                        if latex and len(latex) <= 600:
                            blocks.append({
                                "id": make_id("ax-eq", arxiv_id, len(blocks)),
                                "type": "formula",
                                "latex": latex,
                                "explanation": "",
                            })
                elif el.name == "p":
                    if el.find_parent("table"):
                        continue
                    pt = clean_text(el.get_text(" ", strip=True))
                    if len(pt) >= 24:
                        blocks.append({
                            "id": make_id("ax-p", arxiv_id, len(blocks)),
                            "type": "paragraph",
                            "text": pt,
                        })
    except Exception:
        pass

    _drop_trailing_dangling_paragraphs(blocks)
    author_str = ", ".join(authors[:4]) + (" et al." if len(authors) > 4 else "")
    return {
        "source": "arxiv",
        "via": via,
        "arxivId": arxiv_id,
        "originalUrl": f"https://arxiv.org/abs/{arxiv_id}",
        "title": title,
        "subtitle": f"arXiv:{arxiv_id} · {author_str}" if author_str else f"arXiv:{arxiv_id}",
        "author": author_str,
        "coverImageUrl": cover_url or None,
        "tldr": derive_tldr(blocks, summary),
        "blocks": blocks,
    }


def extract_wechat(url: str) -> dict[str, Any]:
    html, via = fetch_html_stealth(url, headers={"Referer": "https://mp.weixin.qq.com/"})
    soup = BeautifulSoup(html, "lxml")
    title_el = soup.select_one("#activity-name") or soup.find("title")
    title_text = clean_text(title_el.get_text(" ", strip=True)) if title_el else ""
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

    blocks: list[dict[str, Any]] = []
    cover_url = ""
    for el in content_el.find_all(["h2", "h3", "p", "blockquote", "pre", "img"]):
        if el.name == "img":
            iu = normalize_url(str(el.get("data-src") or el.get("src") or ""), url)
            if iu:
                if not cover_url:
                    cover_url = iu
                blocks.append({
                    "id": make_id("wx-fig", url, len(blocks)),
                    "type": "figure",
                    "imageUrl": iu,
                    "caption": clean_text(el.get("alt") or "文章配图"),
                })
        elif el.name in ("h2", "h3"):
            t = clean_text(el.get_text(" ", strip=True))
            if t:
                blocks.append({"id": make_id("wx-h", url, len(blocks)), "type": "heading", "level": 2 if el.name == "h2" else 3, "text": t})
        elif el.name == "blockquote":
            t = clean_text(el.get_text(" ", strip=True))
            if t:
                blocks.append({"id": make_id("wx-q", url, len(blocks)), "type": "quote", "text": t})
        elif el.name == "pre":
            code = el.get_text()
            if code.strip():
                blocks.append({"id": make_id("wx-code", url, len(blocks)), "type": "code", "language": "text", "code": code.strip()})
        elif el.name == "p":
            if el.find_parent("blockquote"):
                continue
            t = clean_text(el.get_text(" ", strip=True))
            if len(t) >= 8:
                blocks.append({"id": make_id("wx-p", url, len(blocks)), "type": "paragraph", "text": t})

    author_str = clean_text(author_el.get_text(" ", strip=True)) if author_el else "微信公众号"
    return {
        "source": "wechat",
        "via": via,
        "originalUrl": url,
        "title": title_text,
        "subtitle": f"{author_str} · 公众号精排",
        "author": author_str,
        "coverImageUrl": cover_url or None,
        "tldr": derive_tldr(blocks, title_text),
        "blocks": blocks,
    }


def extract_blog(url: str) -> dict[str, Any]:
    html, via = fetch_html_stealth(url)
    soup = BeautifulSoup(html, "lxml")

    title_el = (
        soup.select_one("h1.post-title")
        or soup.select_one("article header h1")
        or soup.select_one("header h1")
        or soup.find("title")
        or soup.find("h1")
    )
    title_text = clean_text(title_el.get_text(" ", strip=True)) if title_el else ""
    title_text = re.sub(r"\s*[#|｜·-]\s*Lil'Log.*$", "", title_text).strip()

    for tag in soup.select("script, style, nav, footer, aside, noscript, .toc, #TableOfContents, .post-toc"):
        tag.decompose()

    main = soup.select_one(".post-content") or soup.find("article") or soup.find("main") or soup.find("body") or soup
    blocks: list[dict[str, Any]] = []
    cover_url = ""

    for el in main.find_all(["h2", "h3", "p", "blockquote", "pre", "figure", "table", "img"]):
        if el.find_parent("figure") and el.name != "figure":
            continue
        if el.find_parent(["blockquote", "table"]) and el.name == "p":
            continue
        if el.name == "img" and el.find_parent("figure"):
            continue
        if el.name in ("h2", "h3"):
            ht = clean_text(el.get_text(" ", strip=True))
            if re.search(r"^(References|Citation|Acknowledgements?)\b", ht, re.I):
                break
            if ht:
                blocks.append({
                    "id": make_id("bl-h", url, len(blocks)),
                    "type": "heading",
                    "level": 2 if el.name == "h2" else 3,
                    "text": ht,
                })
        elif el.name == "figure":
            img = el.find("img")
            cap = el.find("figcaption")
            if img and img.get("src"):
                iu = normalize_url(str(img.get("src")), url)
                if iu:
                    if not cover_url:
                        cover_url = iu
                    blocks.append({
                        "id": make_id("bl-fig", url, len(blocks)),
                        "type": "figure",
                        "imageUrl": iu,
                        "caption": clean_text(cap.get_text(" ", strip=True) if cap else (img.get("alt") or "配图")),
                    })
        elif el.name == "img":
            iu = normalize_url(str(el.get("src") or ""), url)
            if iu:
                if not cover_url:
                    cover_url = iu
                blocks.append({
                    "id": make_id("bl-fig", url, len(blocks)),
                    "type": "figure",
                    "imageUrl": iu,
                    "caption": clean_text(el.get("alt") or "配图"),
                })
        elif el.name == "blockquote":
            qt = clean_text(el.get_text(" ", strip=True))
            if qt:
                blocks.append({"id": make_id("bl-q", url, len(blocks)), "type": "quote", "text": qt})
        elif el.name == "pre":
            code_el = el.find("code")
            lang = "text"
            if code_el:
                cls = " ".join(code_el.get("class") or [])
                lm = re.search(r"language-([a-zA-Z0-9_+-]+)", cls)
                if lm:
                    lang = lm.group(1)
            code_txt = (code_el or el).get_text()
            if code_txt.strip():
                blocks.append({"id": make_id("bl-code", url, len(blocks)), "type": "code", "language": lang, "code": code_txt.strip()})
        elif el.name == "table":
            parsed = _parse_html_table(el)
            if parsed:
                blocks.append({"id": make_id("bl-tbl", url, len(blocks)), **parsed})
        elif el.name == "p":
            pt = clean_text(el.get_text(" ", strip=True))
            if len(pt) >= 20:
                blocks.append({"id": make_id("bl-p", url, len(blocks)), "type": "paragraph", "text": pt})

    _drop_trailing_dangling_paragraphs(blocks)
    host = (urlparse(url).hostname or "").replace("www.", "")
    return {
        "source": "blog",
        "via": via,
        "originalUrl": url,
        "title": title_text,
        "subtitle": f"{host} · 技术博客精排",
        "author": host,
        "coverImageUrl": cover_url or None,
        "tldr": derive_tldr(blocks, title_text),
        "blocks": blocks,
    }


def fetch_doc(url: str) -> dict[str, Any]:
    platform = detect_platform(url)
    t0 = time.perf_counter()
    try:
        if platform == "x_thread":
            doc = extract_x(url)
        elif platform == "arxiv":
            doc = extract_arxiv(url)
        elif platform == "wechat":
            doc = extract_wechat(url)
        elif platform == "xiaohongshu":
            return {
                "ok": True,
                "platform": "xiaohongshu",
                "via": "scripts/xhs-crawl.mjs (CDP) + scripts/unlock-xhs-ppt.py (PP-OCRv6)",
                "url": url,
                "elapsedMs": 0,
            }
        else:
            doc = extract_blog(url)
    except Exception as exc:
        return {"ok": False, "platform": platform, "url": url, "error": str(exc), "elapsedMs": int(round((time.perf_counter() - t0) * 1000))}

    quality = evaluate_editorial_quality(doc)
    return {
        "ok": True,
        "platform": platform,
        "via": doc.get("via"),
        "url": url,
        "elapsedMs": int(round((time.perf_counter() - t0) * 1000)),
        "title": doc.get("title"),
        "quality": quality,
        "warning": doc.get("warning"),
        "doc": doc,
    }


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Multi-platform zero-quota editorial AST scraper")
    parser.add_argument("--url", help="Target URL")
    parser.add_argument("--out", help="Write full fetched doc JSON to file")
    parser.add_argument("--batch-verify", action="store_true", help="Score 4 representative benchmark posts")
    args = parser.parse_args()

    if args.batch_verify:
        samples = [
            "https://x.com/ali_taha/status/2081762065392541951",
            "https://x.com/Haojun_Zhao14/status/2133241557436482011",
            "https://arxiv.org/abs/2505.05470",
            "https://lilianweng.github.io/posts/2024-11-28-reward-hacking/",
        ]
        summary = []
        all_pass = True
        for u in samples:
            r = fetch_doc(u)
            q = r.get("quality") or {}
            if not r.get("ok") or not q.get("pass"):
                all_pass = False
            summary.append({
                "ok": r.get("ok"),
                "platform": r.get("platform"),
                "via": r.get("via"),
                "title": r.get("title"),
                "elapsedMs": r.get("elapsedMs"),
                "score": q.get("score"),
                "pass": q.get("pass"),
                "blockTypes": q.get("blockTypes"),
                "blockCount": q.get("blockCount"),
                "charCount": q.get("charCount"),
                "imageCount": q.get("imageCount"),
                "formulaCount": q.get("formulaCount"),
                "tableCount": q.get("tableCount"),
                "issues": q.get("issues"),
                "warning": r.get("warning"),
            })
        print(json.dumps({"ok": all_pass, "results": summary}, ensure_ascii=False, indent=2))
        return

    if not args.url:
        parser.error("Provide --url or --batch-verify")

    res = fetch_doc(args.url)
    if args.out and res.get("doc"):
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(res["doc"], ensure_ascii=False, indent=2), encoding="utf-8")
        res_summary = {k: v for k, v in res.items() if k != "doc"}
        res_summary["savedTo"] = args.out
        print(json.dumps(res_summary, ensure_ascii=False, indent=2))
    else:
        print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
