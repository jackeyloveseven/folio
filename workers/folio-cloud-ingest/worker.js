/**
 * Folio · 作岩居 — Cloudflare Worker 云端自动抓取服务 (folio-cloud-ingest)
 *
 * 直连 R2 桶 `my-public-assets`（绑定名 FOLIO_BUCKET）：
 * - GET  /health       公开健康检查（返回 feedCount / updatedAt）
 * - POST /api/ingest   需鉴权，支持单篇 { url, collectionId?, dryRun? } 或批量 { urls: [] }
 * - GET  /api/queue    需鉴权，查看待抓队列 folio/queue.json
 * - POST /api/queue    需鉴权，追加链接到待抓队列
 * - Cron (0 0 * * *)   每日 08:00 北京时间自动消费队列中的非视频链接
 *
 * 注意：小红书强依赖本人登录态，Worker 绝不绕过验证码/登录墙，直接返回明确提示。
 */

const CDN_BASE = 'https://img.jackeylove.me';
const FEED_KEY = 'folio/feed.json';
const QUEUE_KEY = 'folio/queue.json';
const MAX_BATCH = 8;
const MAX_IMAGES_PER_DOC = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Folio-Token',
};

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function isAuthorized(request, env) {
  const secret = String(env.INGEST_TOKEN || '').trim();
  if (!secret) return false;
  const auth = String(request.headers.get('Authorization') || '');
  if (auth.startsWith('Bearer ') && auth.slice(7).trim() === secret) return true;
  if (String(request.headers.get('X-Folio-Token') || '').trim() === secret) return true;
  return false;
}

function cleanText(s = '') {
  return String(s || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u200b/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*[#¶]\s*$/, '')
    .trim();
}

function detectPlatform(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    if (h.includes('x.com') || h.includes('twitter.com')) return 'x_thread';
    if (h.includes('arxiv.org') || h.includes('ar5iv.labs.arxiv.org')) return 'arxiv';
    if (h.includes('mp.weixin.qq.com')) return 'wechat';
    if (h.includes('xiaohongshu.com') || h.includes('xhslink.com')) return 'xiaohongshu';
    return 'blog';
  } catch {
    return 'blog';
  }
}

function guessCollection(title, text) {
  const s = `${title} ${text}`.toLowerCase();
  if (/grpo|ppo|dpo|rlhf|reward|rlvr|reinforcement/.test(s)) return 'col-rl-reward';
  if (/distill|opd|on-policy/.test(s)) return 'col-opd';
  if (/interpret|mech|circuit|sae|probe|attention/.test(s)) return 'col-interp';
  if (/flow|diffusion|image|video|gen|dit|flux/.test(s)) return 'col-drawing';
  if (/react|next|expo|frontend|css|ui|ux|design/.test(s)) return 'col-frontend';
  if (/agent|tool|workflow|cursor|codex|mcp/.test(s)) return 'col-ideas-tools';
  return 'col-concepts';
}

function extFrom(urlStr, contentType = '') {
  const ct = String(contentType).toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('svg')) return 'svg';
  const low = String(urlStr).toLowerCase();
  if (low.includes('.webp')) return 'webp';
  if (low.includes('.png')) return 'png';
  if (low.includes('.gif')) return 'gif';
  return 'jpg';
}

async function sha1Hex(input) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 20);
}

async function mirrorImageToR2(rawUrl, env, dryRun = false) {
  if (!rawUrl || !rawUrl.startsWith('http')) return rawUrl;
  if (rawUrl.startsWith(`${CDN_BASE}/folio/`)) return rawUrl;
  if (dryRun) return rawUrl;
  try {
    const hash = await sha1Hex(rawUrl);
    for (const ext of ['jpg', 'webp', 'png', 'gif']) {
      const k = `folio/media/${hash}.${ext}`;
      const exists = await env.FOLIO_BUCKET.head(k);
      if (exists) return `${CDN_BASE}/${k}`;
    }
    const headers = { 'User-Agent': UA };
    if (rawUrl.includes('qpic.cn') || rawUrl.includes('weixin.qq.com')) {
      headers.Referer = 'https://mp.weixin.qq.com/';
    }
    const res = await fetch(rawUrl, { headers, redirect: 'follow' });
    if (!res.ok) return rawUrl;
    const ct = res.headers.get('content-type') || 'image/jpeg';
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 100 || buf.byteLength > MAX_IMAGE_BYTES) return rawUrl;
    const ext = extFrom(rawUrl, ct);
    const key = `folio/media/${hash}.${ext}`;
    await env.FOLIO_BUCKET.put(key, buf, {
      httpMetadata: {
        contentType: ct,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
    return `${CDN_BASE}/${key}`;
  } catch {
    return rawUrl;
  }
}

function normalizeUrl(raw, baseUrl) {
  if (!raw) return '';
  const u = String(raw).trim();
  if (u.startsWith('data:') || u.startsWith('javascript:')) return '';
  if (u.startsWith('//')) return `https:${u}`;
  try {
    return new URL(u, baseUrl).href;
  } catch {
    return '';
  }
}

function deriveTldr(blocks, fallback = '') {
  const out = [];
  for (const b of blocks) {
    if (out.length >= 3) break;
    if (b.type === 'paragraph' && b.text && b.text.length >= 36 && b.text.length <= 240) {
      const first = b.text.split(/(?<=[。！？.!?])\s+/)[0] || b.text;
      if (first.length >= 24 && !out.includes(first)) out.push(first.slice(0, 180));
    }
  }
  if (!out.length && fallback) out.push(fallback.slice(0, 180));
  return out;
}

async function fetchXDoc(urlStr, env, dryRun) {
  const m = urlStr.match(/\/(?:x|twitter)\.com\/([^/]+)\/status\/(\d+)/i);
  if (!m) throw new Error('无效的 X 状态链接');
  const [, user, statusId] = m;

  let tweet = null;
  let via = 'fxtwitter';
  try {
    const r = await fetch(`https://api.fxtwitter.com/${user}/status/${statusId}`, {
      headers: { 'User-Agent': 'FolioCloudIngest/0.3' },
    });
    if (r.ok) {
      const j = await r.json();
      tweet = j?.tweet || null;
    }
  } catch {}

  if (!tweet) {
    const r2 = await fetch(`https://api.vxtwitter.com/${user}/status/${statusId}`, {
      headers: { 'User-Agent': 'FolioCloudIngest/0.3' },
    });
    if (!r2.ok) throw new Error(`VxTwitter HTTP ${r2.status}`);
    const vx = await r2.json();
    via = 'vxtwitter';
    tweet = {
      id: statusId,
      text: vx?.text || '',
      created_at: vx?.date || '',
      author: { name: vx?.user_name || user, screen_name: vx?.user_screen_name || user },
      media: { photos: (vx?.mediaURLs || []).map((u) => ({ url: u })) },
    };
  }

  const author = tweet?.author?.name || user;
  const screenName = tweet?.author?.screen_name || user;
  const blocks = [];
  let coverUrl = '';
  let title = '';
  const article = tweet?.article;

  if (article?.title) {
    title = cleanText(article.title);
    if (article.cover_media?.media_info?.original_img_url) {
      coverUrl = await mirrorImageToR2(article.cover_media.media_info.original_img_url, env, dryRun);
    }
    const mediaById = {};
    for (const mm of article.media_entities || []) {
      const mid = String(mm.media_id || mm.id || '');
      const u = mm.media_info?.original_img_url || mm.media_url_https || mm.url || '';
      if (mid && u) mediaById[mid] = u;
    }
    const entityMap = {};
    const rawEm = article.content?.entityMap || article.entityMap || [];
    if (Array.isArray(rawEm)) {
      for (const e of rawEm) {
        if (e && e.key !== undefined && e.value) entityMap[String(e.key)] = e.value;
      }
    } else if (rawEm && typeof rawEm === 'object') {
      for (const [k, v] of Object.entries(rawEm)) entityMap[k] = v;
    }

    let listBuf = [];
    const flushList = () => {
      if (listBuf.length) {
        blocks.push({ id: `cw-call-${blocks.length}`, type: 'callout', title: '要点', items: listBuf });
        listBuf = [];
      }
    };
    let mirroredCount = 0;
    for (const rb of article.content?.blocks || []) {
      const btype = String(rb.type || 'unstyled');
      const txt = cleanText(rb.text || '');
      if (btype === 'unordered-list-item' || btype === 'ordered-list-item') {
        if (txt) listBuf.push(txt);
        continue;
      }
      flushList();
      if (btype === 'atomic') {
        for (const er of rb.entityRanges || []) {
          const ev = entityMap[String(er.key)] || {};
          for (const mi of ev?.data?.mediaItems || []) {
            const rawImg = mediaById[String(mi.mediaId || mi.media_id || '')];
            if (rawImg && mirroredCount < MAX_IMAGES_PER_DOC) {
              mirroredCount++;
              const imgUrl = await mirrorImageToR2(rawImg, env, dryRun);
              if (!coverUrl) coverUrl = imgUrl;
              blocks.push({
                id: `cw-fig-${blocks.length}`,
                type: 'figure',
                imageUrl: imgUrl,
                caption: cleanText(mi.caption || `图 ${mirroredCount}`),
              });
            }
          }
        }
        continue;
      }
      if (!txt) continue;
      if (btype === 'header-one' || btype === 'header-two') {
        blocks.push({ id: `cw-h2-${blocks.length}`, type: 'heading', level: 2, text: txt });
      } else if (btype === 'header-three') {
        blocks.push({ id: `cw-h3-${blocks.length}`, type: 'heading', level: 3, text: txt });
      } else if (btype === 'blockquote') {
        blocks.push({ id: `cw-q-${blocks.length}`, type: 'quote', text: txt });
      } else if (btype === 'code-block') {
        blocks.push({ id: `cw-code-${blocks.length}`, type: 'code', language: 'text', code: String(rb.text || '') });
      } else {
        blocks.push({ id: `cw-p-${blocks.length}`, type: 'paragraph', text: txt });
      }
    }
    flushList();
  } else {
    const body = cleanText(String(tweet.text || '').replace(/\bShow more\s*$/i, ''));
    blocks.push({
      id: `cw-step-0`,
      type: 'thread_step',
      index: 1,
      total: 1,
      text: body,
      timestamp: String(tweet.created_at || ''),
    });
    let idx = 0;
    for (const p of tweet?.media?.photos || []) {
      if (p?.url && idx < MAX_IMAGES_PER_DOC) {
        idx++;
        const imgUrl = await mirrorImageToR2(p.url, env, dryRun);
        if (!coverUrl) coverUrl = imgUrl;
        blocks.push({ id: `cw-fig-${idx}`, type: 'figure', imageUrl: imgUrl, caption: `推文配图 ${idx}` });
      }
    }
    if (tweet?.quote?.text) {
      blocks.push({
        id: 'cw-quote-0',
        type: 'quote',
        text: cleanText(tweet.quote.text),
        attribution: tweet.quote.author?.screen_name ? `@${tweet.quote.author.screen_name}` : '引用推文',
      });
    }
    title = `@${screenName}: ${body.slice(0, 56)}`;
  }

  return {
    source: 'x_thread',
    via,
    originalUrl: urlStr,
    title,
    subtitle: cleanText(article?.preview_text || `@${screenName} · 云端抓取`).slice(0, 180),
    author,
    coverImageUrl: coverUrl || undefined,
    tldr: deriveTldr(blocks, title),
    blocks,
  };
}

async function fetchArxivDoc(urlStr, env, dryRun) {
  const m = urlStr.match(/(\d{4}\.\d{4,5}(?:v\d+)?)/);
  if (!m) throw new Error('无法解析 arXiv ID');
  const arxivId = m[1];

  const atomRes = await fetch(`https://export.arxiv.org/api/query?id_list=${arxivId}`, {
    headers: { 'User-Agent': 'FolioCloudIngest/0.3' },
  });
  if (!atomRes.ok) throw new Error(`arXiv API HTTP ${atomRes.status}`);
  const xml = await atomRes.text();
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/i);
  const entryXml = entryMatch ? entryMatch[1] : xml;
  const title = cleanText((entryXml.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || `arXiv:${arxivId}`);
  const summary = cleanText((entryXml.match(/<summary>([\s\S]*?)<\/summary>/i) || [])[1] || '');
  const authors = [...entryXml.matchAll(/<name>([\s\S]*?)<\/name>/gi)].map((x) => cleanText(x[1])).slice(0, 4);

  const blocks = [];
  if (summary) {
    blocks.push({ id: `ax-h-abs`, type: 'heading', level: 2, text: 'Abstract' });
    blocks.push({ id: `ax-p-abs`, type: 'paragraph', text: summary });
  }

  let via = 'arxiv-api';
  let coverUrl = '';
  try {
    const ar5ivUrl = `https://ar5iv.labs.arxiv.org/html/${arxivId}`;
    const r = await fetch(ar5ivUrl, { headers: { 'User-Agent': UA } });
    if (r.ok) {
      const html = await r.text();
      via = 'arxiv-api + ar5iv';
      const cutAt = html.search(/<h2[^>]*>[^<]*(References|Bibliography|Acknowledgements?)[^<]*<\/h2>/i);
      const bodyHtml = cutAt > 0 ? html.slice(0, cutAt) : html;

      // 提取章节、段落与公式（轻量正则，零依赖）
      const tokenRe =
        /<(h2|h3)[^>]*>([\s\S]*?)<\/\1>|<math[^>]*alttext="([^"]+)"[^>]*>[\s\S]*?<\/math>|<p[^>]*class="[^"]*ltx_p[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
      let match;
      while ((match = tokenRe.exec(bodyHtml)) !== null && blocks.length < 180) {
        if (match[1]) {
          const ht = cleanText(match[2]);
          if (ht && !/^abstract$/i.test(ht)) {
            blocks.push({ id: `ax-h-${blocks.length}`, type: 'heading', level: match[1].toLowerCase() === 'h2' ? 2 : 3, text: ht });
          }
        } else if (match[3]) {
          const latex = cleanText(match[3]);
          if (latex.length >= 6 && latex.length <= 500) {
            blocks.push({ id: `ax-eq-${blocks.length}`, type: 'formula', latex, explanation: '' });
          }
        } else if (match[4]) {
          const pt = cleanText(match[4]);
          if (pt.length >= 28) {
            blocks.push({ id: `ax-p-${blocks.length}`, type: 'paragraph', text: pt });
          }
        }
      }
      // 最多镜像 4 张正文插图
      const imgRe = /<img[^>]+src="([^"]+)"[^>]*>/gi;
      let im;
      let imgCount = 0;
      while ((im = imgRe.exec(bodyHtml)) !== null && imgCount < 4) {
        const abs = normalizeUrl(im[1], ar5ivUrl);
        if (abs && !abs.includes('icon')) {
          imgCount++;
          const mirrored = await mirrorImageToR2(abs, env, dryRun);
          if (!coverUrl) coverUrl = mirrored;
          blocks.splice(Math.min(blocks.length, 3 + imgCount * 2), 0, {
            id: `ax-fig-${imgCount}`,
            type: 'figure',
            imageUrl: mirrored,
            caption: `论文插图 ${imgCount}`,
          });
        }
      }
    }
  } catch {}

  while (blocks.length && blocks[blocks.length - 1].type === 'paragraph' && /[；;：:，,]\s*$/.test(blocks[blocks.length - 1].text || '')) {
    blocks.pop();
  }

  const authorStr = authors.join(', ');
  return {
    source: 'arxiv',
    via,
    originalUrl: `https://arxiv.org/abs/${arxivId}`,
    title,
    subtitle: authorStr ? `arXiv:${arxivId} · ${authorStr}` : `arXiv:${arxivId}`,
    author: authorStr || 'arXiv',
    coverImageUrl: coverUrl || undefined,
    tldr: deriveTldr(blocks, summary),
    blocks,
  };
}

async function fetchHtmlDoc(urlStr, platform, env, dryRun) {
  const headers = { 'User-Agent': UA };
  if (platform === 'wechat') headers.Referer = 'https://mp.weixin.qq.com/';
  const res = await fetch(urlStr, { headers, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const rawHtml = await res.text();

  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '');

  const titleRaw =
    (stripped.match(/id="activity-name"[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] ||
    (stripped.match(/class="[^"]*post-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] ||
    (stripped.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] ||
    (stripped.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] ||
    urlStr;
  const title = cleanText(titleRaw);
  const author =
    cleanText((stripped.match(/id="js_name"[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '') ||
    new URL(urlStr).hostname.replace(/^www\./, '');

  const contentMatch =
    stripped.match(/id="js_content"[^>]*>([\s\S]*)/i) ||
    stripped.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    stripped.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const bodyHtml = contentMatch ? contentMatch[1] : stripped;

  const blocks = [];
  let coverUrl = '';
  let imgCount = 0;
  const tokenRe = /<(h2|h3|p|blockquote|pre)[^>]*>([\s\S]*?)<\/\1>|<img[^>]+(?:data-src|src)="([^"]+)"[^>]*>/gi;
  let m;
  while ((m = tokenRe.exec(bodyHtml)) !== null && blocks.length < 180) {
    if (m[1]) {
      const tag = m[1].toLowerCase();
      const txt = tag === 'pre' ? String(m[2]).replace(/<[^>]+>/g, '').trim() : cleanText(m[2]);
      if (!txt) continue;
      if (tag === 'h2' || tag === 'h3') {
        if (/^(References|Citation|Acknowledgements?)\b/i.test(txt)) break;
        blocks.push({ id: `ht-h-${blocks.length}`, type: 'heading', level: tag === 'h2' ? 2 : 3, text: txt });
      } else if (tag === 'blockquote') {
        blocks.push({ id: `ht-q-${blocks.length}`, type: 'quote', text: txt });
      } else if (tag === 'pre') {
        blocks.push({ id: `ht-c-${blocks.length}`, type: 'code', language: 'text', code: txt });
      } else if (txt.length >= 20) {
        blocks.push({ id: `ht-p-${blocks.length}`, type: 'paragraph', text: txt });
      }
    } else if (m[3] && imgCount < MAX_IMAGES_PER_DOC) {
      const abs = normalizeUrl(m[3], urlStr);
      if (abs) {
        imgCount++;
        const imgUrl = await mirrorImageToR2(abs, env, dryRun);
        if (!coverUrl) coverUrl = imgUrl;
        blocks.push({ id: `ht-fig-${imgCount}`, type: 'figure', imageUrl: imgUrl, caption: `配图 ${imgCount}` });
      }
    }
  }

  return {
    source: platform,
    via: 'cloudflare-worker',
    originalUrl: urlStr,
    title,
    subtitle: `${author} · 云端抓取`,
    author,
    coverImageUrl: coverUrl || undefined,
    tldr: deriveTldr(blocks, title),
    blocks,
  };
}

function toKnowledgeDocument(raw, overrideColId) {
  const fullText = (raw.blocks || []).map((b) => b.text || '').join(' ');
  const wordCount = fullText.length;
  const colId = overrideColId || guessCollection(raw.title || '', fullText);
  const id = `live-cloud-${raw.source}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const nowDate = new Date().toISOString().slice(0, 10);
  return {
    id,
    title: raw.title || raw.originalUrl,
    subtitle: raw.subtitle || '',
    source: raw.source,
    mediaType: raw.source === 'arxiv' ? 'paper' : raw.source === 'x_thread' ? 'thread' : 'essay',
    collectionId: colId,
    topic: colId.replace(/^col-/, '').toUpperCase(),
    author: raw.author || '',
    savedAt: nowDate,
    readingMinutes: Math.max(1, Math.round(wordCount / 450)),
    progress: 0,
    status: 'unread',
    originalUrl: raw.originalUrl,
    coverImageUrl: raw.coverImageUrl,
    tags: ['云端抓取'],
    hasBilingual: false,
    tldr: raw.tldr || [],
    blocks: raw.blocks || [],
  };
}

async function ingestOne(urlStr, opts, env) {
  const t0 = Date.now();
  const platform = detectPlatform(urlStr);
  if (platform === 'xiaohongshu') {
    return { ok: false, url: urlStr, platform, reason: 'xiaohongshu_requires_local_edge', elapsedMs: Date.now() - t0 };
  }
  try {
    let raw;
    if (platform === 'x_thread') raw = await fetchXDoc(urlStr, env, opts.dryRun);
    else if (platform === 'arxiv') raw = await fetchArxivDoc(urlStr, env, opts.dryRun);
    else raw = await fetchHtmlDoc(urlStr, platform, env, opts.dryRun);
    const doc = toKnowledgeDocument(raw, opts.collectionId);
    return {
      ok: (doc.blocks || []).length > 0,
      url: urlStr,
      platform,
      via: raw.via,
      title: doc.title,
      blockCount: doc.blocks.length,
      charCount: doc.blocks.reduce((acc, b) => acc + String(b.text || '').length, 0),
      imageCount: doc.blocks.filter((b) => b.type === 'figure').length,
      formulaCount: doc.blocks.filter((b) => b.type === 'formula').length,
      elapsedMs: Date.now() - t0,
      doc,
    };
  } catch (err) {
    return {
      ok: false,
      url: urlStr,
      platform,
      error: err instanceof Error ? err.message : String(err),
      elapsedMs: Date.now() - t0,
    };
  }
}

function normUrlKey(u = '') {
  return String(u).split('?')[0].replace(/\/+$/, '').toLowerCase();
}

async function appendDocsToR2Feed(newDocs, env) {
  if (!newDocs.length) return { added: 0, total: 0 };
  const existingObj = await env.FOLIO_BUCKET.get(FEED_KEY);
  let feed = { version: '0.3.1', updatedAt: new Date().toISOString(), count: 0, documents: [] };
  if (existingObj) {
    try {
      const parsed = await existingObj.json();
      if (Array.isArray(parsed.documents)) feed = parsed;
    } catch {}
  }
  const seen = new Set(feed.documents.map((d) => normUrlKey(d.originalUrl)));
  const fresh = newDocs.filter((d) => {
    const k = normUrlKey(d.originalUrl);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (fresh.length > 0) {
    feed.documents = [...fresh, ...feed.documents];
    feed.count = feed.documents.length;
    feed.updatedAt = new Date().toISOString();
    feed.version = '0.3.1';
    await env.FOLIO_BUCKET.put(FEED_KEY, JSON.stringify(feed), {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
      },
    });
  }
  return { added: fresh.length, total: feed.documents.length };
}

async function consumeQueue(env) {
  const qObj = await env.FOLIO_BUCKET.get(QUEUE_KEY);
  if (!qObj) return { processed: 0, added: 0, remaining: 0 };
  const queue = await qObj.json().catch(() => []);
  if (!Array.isArray(queue) || queue.length === 0) return { processed: 0, added: 0, remaining: 0 };

  const batch = queue.slice(0, MAX_BATCH);
  const rest = queue.slice(MAX_BATCH);
  const results = [];
  for (const item of batch) {
    const u = typeof item === 'string' ? item : item?.url;
    const col = typeof item === 'object' ? item?.collectionId : undefined;
    if (u) results.push(await ingestOne(u, { collectionId: col, dryRun: false }, env));
  }
  const okDocs = results.filter((r) => r.ok && r.doc).map((r) => r.doc);
  const mergeRes = await appendDocsToR2Feed(okDocs, env);
  await env.FOLIO_BUCKET.put(QUEUE_KEY, JSON.stringify(rest), {
    httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'no-store' },
  });
  return { processed: batch.length, added: mergeRes.added, remaining: rest.length };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);

    if (url.pathname === '/health' && request.method === 'GET') {
      let feedCount = 0;
      let updatedAt = '';
      try {
        const obj = await env.FOLIO_BUCKET.get(FEED_KEY);
        if (obj) {
          const data = await obj.json();
          feedCount = data.count || (Array.isArray(data.documents) ? data.documents.length : 0);
          updatedAt = data.updatedAt || '';
        }
      } catch {}
      return jsonResp({ ok: true, service: 'folio-cloud-ingest', feedCount, updatedAt });
    }

    if (url.pathname === '/api/ingest' && request.method === 'POST') {
      if (!isAuthorized(request, env)) {
        return jsonResp({ ok: false, error: 'Unauthorized' }, 401);
      }
      const body = await request.json().catch(() => ({}));
      const dryRun = Boolean(body.dryRun);
      const collectionId = body.collectionId ? String(body.collectionId) : undefined;
      const list = Array.isArray(body.urls)
        ? body.urls.slice(0, MAX_BATCH)
        : body.url
          ? [String(body.url)]
          : [];
      if (!list.length) return jsonResp({ ok: false, error: 'Missing url or urls[]' }, 400);

      const results = [];
      for (const targetUrl of list) {
        results.push(await ingestOne(targetUrl, { collectionId, dryRun }, env));
      }
      let feedUpdate = { added: 0, total: 0 };
      if (!dryRun) {
        const okDocs = results.filter((r) => r.ok && r.doc).map((r) => r.doc);
        feedUpdate = await appendDocsToR2Feed(okDocs, env);
      }
      return jsonResp({
        ok: results.some((r) => r.ok),
        dryRun,
        feedUpdate,
        results: results.map(({ doc, ...rest }) => rest),
      });
    }

    if (url.pathname === '/api/queue') {
      if (!isAuthorized(request, env)) {
        return jsonResp({ ok: false, error: 'Unauthorized' }, 401);
      }
      if (request.method === 'GET') {
        const qObj = await env.FOLIO_BUCKET.get(QUEUE_KEY);
        const items = qObj ? await qObj.json().catch(() => []) : [];
        return jsonResp({ ok: true, count: items.length, items });
      }
      if (request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const qObj = await env.FOLIO_BUCKET.get(QUEUE_KEY);
        const items = qObj ? await qObj.json().catch(() => []) : [];
        const add = Array.isArray(body.urls) ? body.urls : body.url ? [body.url] : [];
        for (const u of add) items.push({ url: String(u), collectionId: body.collectionId || undefined, addedAt: new Date().toISOString() });
        await env.FOLIO_BUCKET.put(QUEUE_KEY, JSON.stringify(items), {
          httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'no-store' },
        });
        return jsonResp({ ok: true, count: items.length, added: add.length });
      }
    }

    return jsonResp({ ok: false, error: 'Not Found' }, 404);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(consumeQueue(env));
  },
};
