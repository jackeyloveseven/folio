import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'documents.json');
const SOURCES_FILE = path.join(DATA_DIR, 'sources.local.json');
const WEB_DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.FOLIO_PORT || 8787);

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function tryServeDesktopStatic(req, res, pathname) {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || pathname.startsWith('/api/')) {
    return false;
  }
  const indexFile = path.join(WEB_DIST_DIR, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return false;
  }
  const cleanPath = decodeURIComponent(pathname).replace(/^\/+/, '');
  const candidate = path.resolve(WEB_DIST_DIR, cleanPath || 'index.html');
  const isInsideDist =
    candidate === WEB_DIST_DIR || candidate.startsWith(WEB_DIST_DIR + path.sep);
  let targetFile = isInsideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : null;
  if (!targetFile && !path.extname(cleanPath)) {
    targetFile = indexFile;
  }
  if (!targetFile) {
    return false;
  }
  const ext = path.extname(targetFile).toLowerCase();
  res.writeHead(200, {
    'Content-Type': STATIC_MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(targetFile).pipe(res);
  return true;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, '[]', 'utf8');
}

const DEFAULT_SOURCES_CONFIG = {
  xiaohongshu: {
    connected: false,
    mode: 'cookie',
    accountHint: '',
    cookie: '',
    updatedAt: '',
  },
  x_thread: {
    connected: true,
    mode: 'fxtwitter_public',
    accountHint: '公开推文直抓已就绪',
    cookie: '',
    updatedAt: '',
  },
  wechat: {
    connected: true,
    mode: 'link_proxy',
    accountHint: '公众号直抓 + 防盗链图片代理',
    cookie: '',
    updatedAt: '',
  },
  mcp: {
    enabled: false,
    providerName: 'Firecrawl / 自定义 MCP 抓取桥接',
    endpointUrl: '',
    preferMcpForWeb: false,
    updatedAt: '',
  },
};

function loadSourcesConfig() {
  try {
    if (!fs.existsSync(SOURCES_FILE)) return structuredClone(DEFAULT_SOURCES_CONFIG);
    const raw = fs.readFileSync(SOURCES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      xiaohongshu: { ...DEFAULT_SOURCES_CONFIG.xiaohongshu, ...(parsed.xiaohongshu || {}) },
      x_thread: { ...DEFAULT_SOURCES_CONFIG.x_thread, ...(parsed.x_thread || {}) },
      wechat: { ...DEFAULT_SOURCES_CONFIG.wechat, ...(parsed.wechat || {}) },
      mcp: { ...DEFAULT_SOURCES_CONFIG.mcp, ...(parsed.mcp || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SOURCES_CONFIG);
  }
}

function saveSourcesConfig(cfg) {
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

function getSanitizedSourcesStatus() {
  const cfg = loadSourcesConfig();
  return {
    xiaohongshu: {
      id: 'xiaohongshu',
      connected: Boolean(cfg.xiaohongshu.connected || cfg.xiaohongshu.cookie),
      mode: cfg.xiaohongshu.mode,
      accountHint:
        cfg.xiaohongshu.accountHint ||
        (cfg.xiaohongshu.cookie ? '本机已绑定小红书会话 Cookie' : '未绑定登录态（支持口令快录）'),
      hasCredential: Boolean(cfg.xiaohongshu.cookie),
      updatedAt: cfg.xiaohongshu.updatedAt || '',
    },
    x_thread: {
      id: 'x_thread',
      connected: Boolean(cfg.x_thread.connected),
      mode: cfg.x_thread.mode,
      accountHint:
        cfg.x_thread.accountHint ||
        (cfg.x_thread.cookie ? '已绑定 X 书签会话 + FxTwitter 直抓' : 'FxTwitter 公开直抓已就绪'),
      hasCredential: Boolean(cfg.x_thread.cookie),
      updatedAt: cfg.x_thread.updatedAt || '',
    },
    wechat: {
      id: 'wechat',
      connected: Boolean(cfg.wechat.connected),
      mode: cfg.wechat.mode,
      accountHint: cfg.wechat.accountHint || '公众号链接直抓 + 防盗链图片代理',
      hasCredential: Boolean(cfg.wechat.cookie),
      updatedAt: cfg.wechat.updatedAt || '',
    },
    mcp: {
      enabled: Boolean(cfg.mcp.enabled && cfg.mcp.endpointUrl),
      providerName: cfg.mcp.providerName || '自定义 MCP 抓取桥接',
      endpointUrl: cfg.mcp.endpointUrl || '',
      preferMcpForWeb: Boolean(cfg.mcp.preferMcpForWeb),
      updatedAt: cfg.mcp.updatedAt || '',
    },
  };
}

function loadSavedDocs() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveDocs(docs) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(docs, null, 2), 'utf8');
}

function upsertDoc(doc) {
  const existing = loadSavedDocs();
  const filtered = existing.filter(
    (d) => d.id !== doc.id && d.originalUrl !== doc.originalUrl
  );
  const next = [doc, ...filtered];
  saveDocs(next);
  return doc;
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripTags(html = '') {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u200b/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function detectSource(rawUrl) {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('xiaohongshu.com') || lower.includes('xhslink.com')) {
    return 'xiaohongshu';
  }
  if (lower.includes('x.com/') || lower.includes('twitter.com/')) {
    return 'x_thread';
  }
  if (lower.includes('mp.weixin.qq.com')) {
    return 'wechat';
  }
  if (lower.includes('arxiv.org')) {
    return 'arxiv';
  }
  return 'blog';
}

function inferCollectionId(text, source) {
  const s = text.toLowerCase();
  if (/on-policy|distill|opd|教师|蒸馏/.test(s)) {
    return { collectionId: 'col-opd', topic: 'OPD-LIKE' };
  }
  if (
    /grpo|rlhf|rlvr|reward|ppo|强化学习|diffusion.*rl|diffusionnft|flow-grpo|advantage|后训练/.test(s)
  ) {
    return { collectionId: 'col-rl-reward', topic: 'RL & Reward' };
  }
  if (/interpret|可解释|attention.*sink|siglip|clip|表征|电路|mech/.test(s)) {
    return { collectionId: 'col-interp', topic: '可解释性' };
  }
  if (/css|react|frontend|前端|网页|排版|设计系统|ui|figma|typography/.test(s)) {
    return { collectionId: 'col-frontend', topic: '前端' };
  }
  if (/ascii|blender|3d|绘图|插画|渲染|生图|pinterest|视觉/.test(s)) {
    return { collectionId: 'col-drawing', topic: '绘图' };
  }
  if (/agent|mcp|claude|tool|workflow|cursor|ide|开源|工具|产品|nepa/.test(s)) {
    return { collectionId: 'col-ideas-tools', topic: '小想法新工具' };
  }
  if (source === 'arxiv') {
    return { collectionId: 'col-rl-reward', topic: 'RL & Reward' };
  }
  return { collectionId: 'col-concepts', topic: '必备概念' };
}

const COLLECTION_NAMES = {
  'col-concepts': '必备概念',
  'col-rl-reward': 'RL & Reward',
  'col-opd': 'OPD-LIKE',
  'col-interp': '可解释性',
  'col-ideas-tools': '小想法新工具',
  'col-drawing': '绘图',
  'col-frontend': '前端',
  'col-eat': 'eat',
  'col-nice-places': '美好地',
};

function makeProxyImageUrl(rawImgUrl, baseOrigin) {
  if (!rawImgUrl) return undefined;
  let normalized = rawImgUrl.trim();
  if (normalized.startsWith('//')) normalized = `https:${normalized}`;
  if (!/^https?:\/\//i.test(normalized)) return undefined;
  return `${baseOrigin}/api/image-proxy?url=${encodeURIComponent(normalized)}`;
}

function estimateReadingMinutes(blocks) {
  const charCount = blocks.reduce((sum, b) => {
    if (b.text) return sum + b.text.length;
    if (b.zh) return sum + b.zh.length;
    if (b.en) return sum + b.en.length;
    if (b.code) return sum + b.code.length * 0.5;
    return sum;
  }, 0);
  return Math.max(2, Math.min(30, Math.round(charCount / 420)));
}

function buildTldr(blocks, fallback) {
  const sentences = [];
  for (const b of blocks) {
    const t = b.text || b.zh || b.en || '';
    if (t.length >= 24 && sentences.length < 3) {
      sentences.push(t.length > 110 ? `${t.slice(0, 108)}…` : t);
    }
  }
  if (sentences.length === 0 && fallback) sentences.push(fallback);
  return sentences;
}

function extractMetaTag(html, key) {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
      'i'
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1]).trim();
  }
  return '';
}

function markdownToBlocks(md, baseOrigin, docPrefix) {
  const lines = String(md || '').split(/\r?\n/);
  const blocks = [];
  let idx = 0;
  let inCode = false;
  let codeLang = 'code';
  let codeLines = [];
  let paraBuf = [];

  const flushPara = () => {
    const text = paraBuf.join(' ').trim();
    paraBuf = [];
    if (text.length >= 6) {
      blocks.push({ id: `${docPrefix}-mp-${idx++}`, type: 'paragraph', text });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      flushPara();
      if (!inCode) {
        inCode = true;
        codeLang = line.slice(3).trim() || 'code';
        codeLines = [];
      } else {
        inCode = false;
        blocks.push({
          id: `${docPrefix}-mc-${idx++}`,
          type: 'code',
          language: codeLang,
          code: codeLines.join('\n'),
        });
      }
      continue;
    }
    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }
    if (!line) {
      flushPara();
      continue;
    }
    const imgMatch = line.match(/^!\[([^\]]*)\]\((https?:\/\/[^)]+)\)/);
    if (imgMatch) {
      flushPara();
      const proxied = makeProxyImageUrl(imgMatch[2], baseOrigin);
      if (proxied) {
        blocks.push({
          id: `${docPrefix}-mi-${idx++}`,
          type: 'figure',
          imageUrl: proxied,
          caption: imgMatch[1] || '',
        });
      }
      continue;
    }
    if (line.startsWith('### ')) {
      flushPara();
      blocks.push({ id: `${docPrefix}-mh-${idx++}`, type: 'heading', level: 3, text: line.slice(4).trim() });
      continue;
    }
    if (line.startsWith('## ') || line.startsWith('# ')) {
      flushPara();
      blocks.push({
        id: `${docPrefix}-mh-${idx++}`,
        type: 'heading',
        level: 2,
        text: line.replace(/^#+\s+/, '').trim(),
      });
      continue;
    }
    if (line.startsWith('> ')) {
      flushPara();
      blocks.push({ id: `${docPrefix}-mq-${idx++}`, type: 'quote', text: line.slice(2).trim() });
      continue;
    }
    paraBuf.push(line);
  }
  flushPara();
  return blocks.slice(0, 80);
}

function htmlToBlocks(contentHtml, baseOrigin, docPrefix) {
  const blocks = [];
  let idx = 0;

  const cleaned = contentHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

  const tokenRe =
    /<(h[1-3]|p|blockquote|pre|img|section)[^>]*>([\s\S]*?)<\/\1>|<img[^>]+>/gi;

  let match;
  const seenText = new Set();
  const seenImg = new Set();

  while ((match = tokenRe.exec(cleaned)) !== null && blocks.length < 70) {
    const full = match[0];
    const tag = (match[1] || 'img').toLowerCase();
    const inner = match[2] || '';

    if (tag === 'img' || full.toLowerCase().startsWith('<img')) {
      const srcMatch =
        full.match(/data-src=["']([^"']+)["']/i) ||
        full.match(/src=["']([^"']+)["']/i);
      const altMatch = full.match(/alt=["']([^"']*)["']/i);
      const rawSrc = srcMatch?.[1];
      if (
        rawSrc &&
        !rawSrc.startsWith('data:') &&
        !/avatar|emoji|icon|qrcode|spacer|1x1/i.test(rawSrc) &&
        !seenImg.has(rawSrc)
      ) {
        seenImg.add(rawSrc);
        const proxied = makeProxyImageUrl(rawSrc, baseOrigin);
        if (proxied) {
          blocks.push({
            id: `${docPrefix}-img-${idx++}`,
            type: 'figure',
            imageUrl: proxied,
            caption: decodeHtmlEntities(altMatch?.[1] || '').trim(),
          });
        }
      }
      continue;
    }

    if (tag === 'p' || tag === 'section') {
      const nestedImgs = [...inner.matchAll(/<img[^>]+>/gi)];
      for (const imgM of nestedImgs) {
        const imgTag = imgM[0];
        const srcMatch =
          imgTag.match(/data-src=["']([^"']+)["']/i) ||
          imgTag.match(/src=["']([^"']+)["']/i);
        const rawSrc = srcMatch?.[1];
        if (
          rawSrc &&
          !rawSrc.startsWith('data:') &&
          !/avatar|emoji|icon|qrcode|spacer|1x1/i.test(rawSrc) &&
          !seenImg.has(rawSrc)
        ) {
          seenImg.add(rawSrc);
          const proxied = makeProxyImageUrl(rawSrc, baseOrigin);
          if (proxied) {
            blocks.push({
              id: `${docPrefix}-img-${idx++}`,
              type: 'figure',
              imageUrl: proxied,
              caption: '',
            });
          }
        }
      }
    }

    if (tag === 'section' && /<(p|section|div|h[1-3]|blockquote|pre)/i.test(inner)) {
      continue;
    }

    const text = stripTags(inner);
    if (!text || text.length < 4 || seenText.has(text)) continue;
    seenText.add(text);

    if (tag === 'h1' || tag === 'h2') {
      blocks.push({ id: `${docPrefix}-h-${idx++}`, type: 'heading', level: 2, text });
    } else if (tag === 'h3') {
      blocks.push({ id: `${docPrefix}-h-${idx++}`, type: 'heading', level: 3, text });
    } else if (tag === 'blockquote') {
      blocks.push({ id: `${docPrefix}-q-${idx++}`, type: 'quote', text });
    } else if (tag === 'pre') {
      blocks.push({
        id: `${docPrefix}-c-${idx++}`,
        type: 'code',
        language: 'code',
        code: text,
      });
    } else if (text.length >= 10) {
      blocks.push({ id: `${docPrefix}-p-${idx++}`, type: 'paragraph', text });
    }
  }

  return blocks;
}

async function tryFetchViaMcpBridge(rawUrl, baseOrigin, docId, mcpCfg) {
  if (!mcpCfg?.enabled || !mcpCfg?.endpointUrl) return null;
  try {
    const res = await fetch(mcpCfg.endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl, formats: ['markdown'] }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const md = json.markdown || json.data?.markdown || json.content || '';
    const title = json.title || json.metadata?.title || json.data?.metadata?.title || '';
    if (!md || md.length < 40) return null;
    const blocks = markdownToBlocks(md, baseOrigin, docId);
    if (blocks.length === 0) return null;
    return {
      title: title || new URL(rawUrl).hostname,
      subtitle: `已通过 MCP 抓取通道（${mcpCfg.providerName || 'MCP Bridge'}）清洗重排。`,
      author: json.metadata?.author || new URL(rawUrl).hostname,
      authorHandle: 'MCP Bridge',
      coverImageUrl: makeProxyImageUrl(json.metadata?.ogImage || '', baseOrigin),
      blocks,
      hasBilingual: false,
      mediaType: 'essay',
    };
  } catch {
    return null;
  }
}

async function fetchWechat(rawUrl, baseOrigin, docId) {
  const res = await fetch(rawUrl, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    redirect: 'follow',
  });
  const html = await res.text();
  const titleMatch = html.match(/id=["']activity-name["'][^>]*>([\s\S]*?)<\/h1>/i);
  const authorMatch = html.match(/id=["']js_name["'][^>]*>([\s\S]*?)<\/a>/i);
  const title =
    stripTags(titleMatch?.[1] || '') ||
    extractMetaTag(html, 'og:title') ||
    '微信公众号文章';
  const author = stripTags(authorMatch?.[1] || '') || '微信公众号';
  const desc = extractMetaTag(html, 'og:description') || '已从微信原链接清洗重构为暖纸专栏正文。';
  const coverRaw = extractMetaTag(html, 'og:image');

  const contentStart = html.indexOf('id="js_content"');
  let bodyHtml = html;
  if (contentStart !== -1) {
    const slice = html.slice(contentStart, contentStart + 250000);
    const endIdx = slice.indexOf('<script');
    bodyHtml = endIdx !== -1 ? slice.slice(0, endIdx) : slice;
  }

  const blocks = htmlToBlocks(bodyHtml, baseOrigin, docId);
  if (blocks.length === 0) {
    blocks.push({ id: `${docId}-fallback`, type: 'paragraph', text: desc });
  }

  return {
    title,
    subtitle: desc,
    author,
    authorHandle: '微信公众号',
    coverImageUrl: makeProxyImageUrl(coverRaw, baseOrigin),
    blocks,
    hasBilingual: false,
    mediaType: 'essay',
  };
}

async function fetchXThread(rawUrl, baseOrigin, docId) {
  const m = rawUrl.match(/(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i);
  if (!m) {
    throw new Error('请提供包含 /status/数字 的 X 推文链接');
  }
  const [, user, statusId] = m;
  const apiUrl = `https://api.fxtwitter.com/${user}/status/${statusId}`;
  const res = await fetch(apiUrl, { headers: { 'User-Agent': 'FolioReader/0.2' } });
  if (!res.ok) {
    throw new Error(`X 推文接口返回状态 ${res.status}，请确认网络或到「来源」页配置 MCP/快录`);
  }
  const json = await res.json();
  const tweet = json?.tweet;
  if (!tweet) throw new Error('未能解析该 X 推文内容');

  const rawText = tweet.text || '';
  const paragraphs = rawText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const blocks = paragraphs.map((p, i) => ({
    id: `${docId}-t-${i}`,
    type: 'thread_step',
    index: i + 1,
    total: paragraphs.length,
    timestamp: tweet.created_at ? String(tweet.created_at).slice(0, 16) : `推文段落 ${i + 1}`,
    text: p,
  }));

  const photos = tweet.media?.photos || [];
  let coverImageUrl;
  photos.forEach((ph, i) => {
    const proxied = makeProxyImageUrl(ph.url, baseOrigin);
    if (proxied) {
      if (!coverImageUrl) coverImageUrl = proxied;
      blocks.push({
        id: `${docId}-ximg-${i}`,
        type: 'figure',
        imageUrl: proxied,
        caption: ph.altText || `原推配图 ${i + 1}`,
      });
    }
  });

  if (tweet.quote?.text) {
    blocks.push({
      id: `${docId}-quote`,
      type: 'quote',
      text: tweet.quote.text,
      attribution: `引用自 @${tweet.quote.author?.screen_name || 'author'}`,
    });
  }

  const firstLine = (paragraphs[0] || rawText).slice(0, 56);
  const title = firstLine.length >= 56 ? `${firstLine}…` : firstLine || `@${user} 的 X 笔记`;

  return {
    title,
    subtitle: `已从 X 原链接完整提取正文${photos.length ? `与 ${photos.length} 张高清原图` : ''}。`,
    author: tweet.author?.name || `@${user}`,
    authorHandle: `@${tweet.author?.screen_name || user}`,
    coverImageUrl,
    blocks,
    hasBilingual: false,
    mediaType: 'thread',
  };
}

async function fetchXiaohongshu(rawUrl, baseOrigin, docId, sourcesCfg) {
  const headers = {
    'User-Agent': BROWSER_UA,
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Referer: 'https://www.xiaohongshu.com/',
  };
  if (sourcesCfg?.xiaohongshu?.cookie) {
    headers.Cookie = sourcesCfg.xiaohongshu.cookie;
  }

  const res = await fetch(rawUrl, { headers, redirect: 'follow' });
  const html = await res.text();
  const title =
    extractMetaTag(html, 'og:title').replace(/\s*-\s*小红书$/, '') ||
    stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(
      /\s*-\s*小红书$/,
      ''
    );
  const desc = extractMetaTag(html, 'og:description');
  const ogImages = [
    ...html.matchAll(/<meta[^>]+(?:name|property)=["']og:image["'][^>]+content=["']([^"']+)["']/gi),
  ]
    .map((m) => m[1])
    .filter(Boolean);

  let noteDesc = desc;
  let author = '小红书作者';
  const imageUrls = [...ogImages];

  const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})<\/script>/);
  if (stateMatch?.[1]) {
    try {
      const cleanedJson = stateMatch[1].replace(/:\s*undefined/g, ':null');
      const state = JSON.parse(cleanedJson);
      const noteMap = state?.note?.noteDetailMap || {};
      const firstKey = Object.keys(noteMap)[0];
      const note = firstKey ? noteMap[firstKey]?.note : null;
      if (note) {
        if (note.desc) noteDesc = note.desc;
        if (note.user?.nickname) author = note.user.nickname;
        if (Array.isArray(note.imageList)) {
          note.imageList.forEach((img) => {
            const u = img.urlDefault || img.urlPre || img.url;
            if (u && !imageUrls.includes(u)) imageUrls.push(u);
          });
        }
      }
    } catch {
      // 回退到 og meta
    }
  }

  if (!title && !noteDesc) {
    throw new Error(
      '小红书触发登录墙：请在「来源 → 小红书」绑定本机浏览器 Cookie，或改用「文本快录」导入'
    );
  }

  const blocks = [];
  const proxiedImages = imageUrls
    .slice(0, 9)
    .map((u) => makeProxyImageUrl(u, baseOrigin))
    .filter(Boolean);

  if (proxiedImages.length > 0) {
    blocks.push({
      id: `${docId}-gallery`,
      type: 'hero_gallery',
      slides: proxiedImages.map((imgUrl, i) => ({
        id: `s-${i}`,
        imageUrl: imgUrl,
        title: `图 ${i + 1} / ${proxiedImages.length}`,
        caption: `小红书原帖高清配图 ${i + 1}（点击全屏放大）`,
      })),
    });
  }

  const cleanedLines = (noteDesc || title)
    .replace(/#[^#\s]+\[话题\]#/g, '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  cleanedLines.forEach((line, i) => {
    blocks.push({ id: `${docId}-p-${i}`, type: 'paragraph', text: line });
  });

  return {
    title: title || cleanedLines[0]?.slice(0, 42) || '小红书收藏笔记',
    subtitle: (noteDesc || '').slice(0, 120) || '已从小红书原链接提取图文并重排为暖纸专栏。',
    author,
    authorHandle: '小红书收藏',
    coverImageUrl: proxiedImages[0],
    blocks,
    hasBilingual: false,
    mediaType: 'gallery_post',
  };
}

async function fetchArxiv(rawUrl, baseOrigin, docId) {
  const idMatch = rawUrl.match(/arxiv\.org\/(?:abs|pdf|html)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)/i);
  if (!idMatch) {
    throw new Error('未识别到标准 arXiv 编号（如 arxiv.org/abs/2505.05470）');
  }
  const arxivId = idMatch[1];
  const apiRes = await fetch(`https://export.arxiv.org/api/query?id_list=${arxivId}`, {
    headers: { 'User-Agent': 'FolioReader/0.2' },
  });
  const xml = await apiRes.text();
  const entry = (xml.match(/<entry>([\s\S]*?)<\/entry>/) || [])[1] || '';
  const title = stripTags((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '')
    .replace(/\s+/g, ' ')
    .trim();
  const summary = stripTags((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '')
    .replace(/\s+/g, ' ')
    .trim();
  const authors = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)]
    .map((m) => stripTags(m[1]))
    .slice(0, 4)
    .join(', ');

  const blocks = [
    {
      id: `${docId}-h-abs`,
      type: 'heading',
      level: 2,
      text: 'Abstract · 论文摘要',
      enText: 'Abstract',
    },
    {
      id: `${docId}-abs`,
      type: 'bilingual',
      en: summary || 'Unable to load abstract.',
      zh: `【arXiv:${arxivId} 原文已拉取】点击本段可呼出 Claude 伴读，或由 PC 端 Skill 生成中英精译与架构拆解。`,
    },
  ];

  try {
    const ar5ivRes = await fetch(`https://ar5iv.labs.arxiv.org/html/${arxivId}`, {
      headers: { 'User-Agent': BROWSER_UA },
    });
    if (ar5ivRes.ok) {
      const html = await ar5ivRes.text();
      const bodyStart = html.indexOf('<article');
      if (bodyStart !== -1) {
        const parsed = htmlToBlocks(
          html.slice(bodyStart, bodyStart + 65000),
          baseOrigin,
          `${docId}-ar5`
        ).slice(0, 18);
        if (parsed.length > 0) {
          blocks.push({
            id: `${docId}-h-body`,
            type: 'heading',
            level: 2,
            text: '正文节选（自动从 ar5iv HTML 流体化重排）',
          });
          blocks.push(...parsed);
        }
      }
    }
  } catch {
    // ar5iv 不可达时保留摘要
  }

  return {
    title: title || `arXiv:${arxivId}`,
    subtitle: summary.slice(0, 140),
    author: authors || 'arXiv Authors',
    authorHandle: `arXiv:${arxivId}`,
    coverImageUrl: undefined,
    blocks,
    hasBilingual: true,
    mediaType: 'paper',
  };
}

async function fetchWebBlog(rawUrl, baseOrigin, docId, sourcesCfg) {
  if (sourcesCfg?.mcp?.enabled && sourcesCfg?.mcp?.preferMcpForWeb) {
    const mcpResult = await tryFetchViaMcpBridge(rawUrl, baseOrigin, docId, sourcesCfg.mcp);
    if (mcpResult) return mcpResult;
  }

  const res = await fetch(rawUrl, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  });
  const html = await res.text();
  const title =
    extractMetaTag(html, 'og:title') ||
    stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') ||
    rawUrl;
  const desc = extractMetaTag(html, 'og:description') || '已提取网页正文并重构为暖纸阅读格式。';
  const author =
    extractMetaTag(html, 'author') ||
    extractMetaTag(html, 'og:site_name') ||
    new URL(rawUrl).hostname;
  const coverRaw = extractMetaTag(html, 'og:image');

  const articleMatch =
    html.match(/<article[\s\S]*?<\/article>/i) ||
    html.match(/<main[\s\S]*?<\/main>/i);
  const targetHtml = articleMatch ? articleMatch[0] : html;
  const blocks = htmlToBlocks(targetHtml, baseOrigin, docId);

  if (blocks.length < 3 && sourcesCfg?.mcp?.enabled) {
    const mcpResult = await tryFetchViaMcpBridge(rawUrl, baseOrigin, docId, sourcesCfg.mcp);
    if (mcpResult) return mcpResult;
  }

  if (blocks.length === 0) {
    blocks.push({ id: `${docId}-desc`, type: 'paragraph', text: desc });
  }

  return {
    title,
    subtitle: desc,
    author,
    authorHandle: new URL(rawUrl).hostname,
    coverImageUrl: makeProxyImageUrl(coverRaw, baseOrigin),
    blocks,
    hasBilingual: false,
    mediaType: 'essay',
  };
}

function extractReadableTextFromPdfBuffer(pdfBuffer) {
  const latin = pdfBuffer.toString('latin1');
  const chunks = [];

  const collectFromTextOps = (streamText) => {
    const tjMatches = streamText.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g);
    for (const m of tjMatches) {
      const cleaned = m[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\([()\\])/g, '$1')
        .trim();
      if (cleaned.length >= 2 && /[A-Za-z0-9\u4e00-\u9fa5]/.test(cleaned)) {
        chunks.push(cleaned);
      }
    }
    const tjArrMatches = streamText.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
    for (const m of tjArrMatches) {
      const parts = [...m[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)].map((p) =>
        p[1].replace(/\\([()\\])/g, '$1')
      );
      const joined = parts.join('').replace(/\s+/g, ' ').trim();
      if (joined.length >= 3 && /[A-Za-z0-9\u4e00-\u9fa5]/.test(joined)) {
        chunks.push(joined);
      }
    }
  };

  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let scanned = 0;
  while ((match = streamRe.exec(latin)) !== null && scanned < 120) {
    scanned++;
    const rawSlice = Buffer.from(match[1], 'latin1');
    let decoded = '';
    try {
      decoded = zlib.inflateSync(rawSlice).toString('latin1');
    } catch {
      decoded = match[1];
    }
    if (decoded.includes('Tj') || decoded.includes('TJ')) {
      collectFromTextOps(decoded);
    }
    if (chunks.length > 260) break;
  }

  const merged = chunks
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/([.!?。！？])\s+(?=[A-Z\u4e00-\u9fa5])/g, '$1\n\n');

  return merged
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 18)
    .slice(0, 36);
}

function ingestPdfDocument({ fileName, base64Data, title, collectionId }) {
  const safeName = String(fileName || 'uploaded-paper.pdf').trim();
  const docId = `live-pdf-${Date.now()}`;
  const cleanTitle =
    (title && title.trim()) ||
    safeName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() ||
    '本地导入 PDF 文档';

  let paragraphs = [];
  if (base64Data) {
    const pureB64 = String(base64Data).replace(/^data:application\/pdf;base64,/i, '');
    const buf = Buffer.from(pureB64, 'base64');
    paragraphs = extractReadableTextFromPdfBuffer(buf);
  }

  const blocks = [];
  if (paragraphs.length > 0) {
    blocks.push({
      id: `${docId}-callout`,
      type: 'callout',
      title: `已从本地 PDF「${safeName}」提取 ${paragraphs.length} 段正文`,
      items: [
        '已完成流体化单栏重排（摆脱双栏缩放）。',
        '如需高质量公式与深度中英精译，可在 PC 端调用翻译/提炼 Skill 增强本篇。',
      ],
    });
    paragraphs.forEach((p, i) => {
      blocks.push({ id: `${docId}-p-${i}`, type: 'paragraph', text: p });
    });
  } else {
    blocks.push({
      id: `${docId}-scan-tip`,
      type: 'callout',
      title: `已收录 PDF「${safeName}」（检测到压缩字体或扫描版图片层）`,
      items: [
        '该 PDF 未包含标准明文文本流（常见于扫描件或 CID 压缩字体论文）。',
        '建议直接粘贴该论文的 arXiv 编号走 ar5iv HTML 流体化，或在「来源 → MCP 引擎」接入 OCR/PDF 解析服务。',
      ],
    });
  }

  const inferred = inferCollectionId(`${cleanTitle} ${paragraphs.slice(0, 3).join(' ')}`, 'arxiv');
  const finalCollectionId = collectionId || inferred.collectionId;
  const topic = COLLECTION_NAMES[finalCollectionId] || inferred.topic;

  const doc = {
    id: docId,
    collectionId: finalCollectionId,
    title: cleanTitle,
    subtitle:
      paragraphs[0]?.slice(0, 125) ||
      `来自本地 PDF 文件 ${safeName}，已归入「${topic}」专辑。`,
    source: 'arxiv',
    sourceAccountLabel: `PDF 导入 · ${topic}`,
    originalUrl: `file://local/${encodeURIComponent(safeName)}`,
    author: '本地 PDF 文档',
    authorHandle: safeName,
    savedAt: '刚刚导入',
    readingMinutes: estimateReadingMinutes(blocks),
    topic,
    tags: [topic, 'PDF 导入'],
    mediaType: 'paper',
    coverFigureKey: 'arxiv_test_time',
    tldr: buildTldr(blocks, cleanTitle),
    hasBilingual: false,
    blocks,
    progress: 0,
    status: 'unread',
    isTodayPick: true,
  };

  return upsertDoc(doc);
}

async function ingestSingleUrl(rawUrl, preferredCollectionId, baseOrigin) {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('链接必须以 http:// 或 https:// 开头');
  }
  const source = detectSource(url);
  const docId = `live-${source}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const sourcesCfg = loadSourcesConfig();

  let extracted;
  if (source === 'wechat') {
    extracted = await fetchWechat(url, baseOrigin, docId);
  } else if (source === 'x_thread') {
    extracted = await fetchXThread(url, baseOrigin, docId);
  } else if (source === 'xiaohongshu') {
    extracted = await fetchXiaohongshu(url, baseOrigin, docId, sourcesCfg);
  } else if (source === 'arxiv') {
    extracted = await fetchArxiv(url, baseOrigin, docId);
  } else {
    extracted = await fetchWebBlog(url, baseOrigin, docId, sourcesCfg);
  }

  const inferred = inferCollectionId(`${extracted.title} ${extracted.subtitle}`, source);
  const collectionId = preferredCollectionId || inferred.collectionId;
  const topic = COLLECTION_NAMES[collectionId] || inferred.topic;

  const accountLabels = {
    xiaohongshu: `小红书 · ${topic}`,
    x_thread: `X 书签 · ${topic}`,
    wechat: `微信收藏 · ${topic}`,
    blog: `网页博客 · ${topic}`,
    arxiv: `arXiv · ${topic}`,
  };

  const doc = {
    id: docId,
    collectionId,
    title: extracted.title,
    subtitle: extracted.subtitle,
    source,
    sourceAccountLabel: accountLabels[source],
    originalUrl: url,
    author: extracted.author,
    authorHandle: extracted.authorHandle,
    savedAt: '刚刚导入',
    readingMinutes: estimateReadingMinutes(extracted.blocks),
    topic,
    tags: [topic, '真实导入'],
    mediaType: extracted.mediaType,
    coverFigureKey:
      source === 'arxiv'
        ? 'arxiv_test_time'
        : source === 'wechat'
        ? 'wechat_rl_paradigm'
        : source === 'x_thread'
        ? 'x_agent_loop'
        : 'sync_xhs_mcp',
    coverImageUrl: extracted.coverImageUrl,
    tldr: buildTldr(extracted.blocks, extracted.subtitle),
    hasBilingual: extracted.hasBilingual,
    blocks: extracted.blocks,
    progress: 0,
    status: 'unread',
    isTodayPick: true,
  };

  return upsertDoc(doc);
}

function ingestFromRawText({ title, url, rawText, source, collectionId }) {
  const cleanText = String(rawText || '').trim();
  if (!cleanText) throw new Error('请粘贴至少一段正文内容');
  const detectedSource = source || (url ? detectSource(url) : 'xiaohongshu');
  const docId = `live-text-${Date.now()}`;
  const lines = cleanText
    .replace(/#[^#\s]+\[话题\]#/g, '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const finalTitle = (title && title.trim()) || lines[0]?.slice(0, 52) || '手动快录笔记';
  const bodyLines = lines.length > 1 && !title ? lines.slice(1) : lines;
  const blocks = bodyLines.map((line, i) => {
    const isSubHeading = line.length < 28 && /^[一二三四五六七八九十\d]+[、.．\s]/.test(line);
    return isSubHeading
      ? { id: `${docId}-h-${i}`, type: 'heading', level: 2, text: line }
      : { id: `${docId}-p-${i}`, type: 'paragraph', text: line };
  });

  const inferred = inferCollectionId(`${finalTitle} ${cleanText.slice(0, 200)}`, detectedSource);
  const finalCollectionId = collectionId || inferred.collectionId;
  const topic = COLLECTION_NAMES[finalCollectionId] || inferred.topic;

  const doc = {
    id: docId,
    collectionId: finalCollectionId,
    title: finalTitle,
    subtitle: bodyLines[0]?.slice(0, 120) || '已通过粘贴快录重构为暖纸专栏正文。',
    source: detectedSource,
    sourceAccountLabel: `快录 · ${topic}`,
    originalUrl: (url && url.trim()) || 'https://folio.local/manual-clip',
    author: '我的收藏快录',
    authorHandle: detectedSource,
    savedAt: '刚刚导入',
    readingMinutes: estimateReadingMinutes(blocks),
    topic,
    tags: [topic, '快录导入'],
    mediaType: 'essay',
    coverFigureKey: 'sync_xhs_mcp',
    tldr: buildTldr(blocks, finalTitle),
    hasBilingual: false,
    blocks,
    progress: 0,
    status: 'unread',
    isTodayPick: true,
  };

  return upsertDoc(doc);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error('请求体过大（单个 PDF 请小于 8MB）'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const host = req.headers.host || `localhost:${PORT}`;
  const baseOrigin = `http://${host}`;
  const reqUrl = new URL(req.url || '/', baseOrigin);

  try {
    if (req.method === 'GET' && reqUrl.pathname === '/api/health') {
      const docs = loadSavedDocs();
      return sendJson(res, 200, {
        ok: true,
        count: docs.length,
        port: PORT,
        sources: getSanitizedSourcesStatus(),
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/sources/status') {
      return sendJson(res, 200, { sources: getSanitizedSourcesStatus() });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/sources/config') {
      const body = await readJsonBody(req, 512 * 1024);
      const cfg = loadSourcesConfig();
      const now = new Date().toLocaleTimeString('zh-CN', { hour12: false });

      if (body.target === 'mcp') {
        cfg.mcp = {
          ...cfg.mcp,
          enabled: Boolean(body.enabled),
          providerName: String(body.providerName || cfg.mcp.providerName).trim(),
          endpointUrl: String(body.endpointUrl || '').trim(),
          preferMcpForWeb: Boolean(body.preferMcpForWeb),
          updatedAt: now,
        };
      } else if (['xiaohongshu', 'x_thread', 'wechat'].includes(body.target)) {
        const key = body.target;
        if (body.disconnect) {
          cfg[key] = {
            ...DEFAULT_SOURCES_CONFIG[key],
            connected: false,
            cookie: '',
            accountHint: '已断开登录态',
            updatedAt: now,
          };
        } else {
          cfg[key] = {
            ...cfg[key],
            connected: true,
            mode: body.mode || cfg[key].mode,
            accountHint: String(body.accountHint || cfg[key].accountHint || '').trim(),
            ...(typeof body.cookie === 'string' && body.cookie.trim()
              ? { cookie: body.cookie.trim() }
              : {}),
            updatedAt: now,
          };
        }
      } else {
        return sendJson(res, 400, { error: '不支持的来源配置目标' });
      }

      saveSourcesConfig(cfg);
      return sendJson(res, 200, { ok: true, sources: getSanitizedSourcesStatus() });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/documents') {
      return sendJson(res, 200, { documents: loadSavedDocs() });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/image-proxy') {
      const target = reqUrl.searchParams.get('url');
      if (!target || !/^https?:\/\//i.test(target)) {
        return sendJson(res, 400, { error: '无效图片地址' });
      }
      const u = new URL(target);
      let referer = `${u.protocol}//${u.host}/`;
      if (u.host.includes('qpic.cn') || u.host.includes('weixin')) {
        referer = 'https://mp.weixin.qq.com/';
      } else if (u.host.includes('xhscdn.com') || u.host.includes('xiaohongshu')) {
        referer = 'https://www.xiaohongshu.com/';
      }
      const upstream = await fetch(target, {
        headers: { 'User-Agent': BROWSER_UA, Referer: referer },
        redirect: 'follow',
      });
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!upstream.ok || !contentType.startsWith('image/')) {
        res.writeHead(404);
        res.end();
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(buf);
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest') {
      const body = await readJsonBody(req);
      const urls = Array.isArray(body.urls)
        ? body.urls
        : body.url
        ? [body.url]
        : [];
      if (urls.length === 0) {
        return sendJson(res, 400, { error: '请提供至少一条原链接' });
      }
      const created = [];
      const errors = [];
      for (const u of urls) {
        try {
          const doc = await ingestSingleUrl(u, body.collectionId, baseOrigin);
          created.push(doc);
        } catch (err) {
          errors.push({
            url: u,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
      if (created.length === 0) {
        return sendJson(res, 422, {
          error: errors[0]?.message || '抓取失败',
          errors,
        });
      }
      return sendJson(res, 200, { documents: created, errors });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest-text') {
      const body = await readJsonBody(req);
      const doc = ingestFromRawText(body);
      return sendJson(res, 200, { document: doc });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest-pdf') {
      const body = await readJsonBody(req, 14 * 1024 * 1024);
      const doc = ingestPdfDocument(body);
      return sendJson(res, 200, { document: doc });
    }

    if (tryServeDesktopStatic(req, res, reqUrl.pathname)) {
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : '服务器内部错误',
    });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[Folio Ingest Engine] 已启动：http://localhost:${PORT}`);
  console.log(`[Folio Ingest Engine] 持久数据仓：${DATA_FILE}`);
});
