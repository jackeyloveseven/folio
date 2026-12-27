import http from 'node:http';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'documents.json');
const SOURCES_FILE = path.join(DATA_DIR, 'sources.local.json');
const STATE_FILE = path.join(DATA_DIR, 'app-state.local.json');
const LOGS_FILE = path.join(DATA_DIR, 'ingest-logs.local.json');
const SYNTHESES_FILE = path.join(DATA_DIR, 'syntheses.local.json');
const WEB_DIST_DIR = path.resolve(__dirname, '..', 'dist');
const EXPORTS_DIR = path.resolve(__dirname, '..', 'exports');
const IMAGE_CACHE_DIR = path.join(DATA_DIR, 'image-cache');
const IMAGE_CACHE_LIMIT_BYTES = 200 * 1024 * 1024;
const PORT = Number(process.env.FOLIO_PORT || 8787);
const FETCH_TIMEOUT_MS = Number(process.env.FOLIO_FETCH_TIMEOUT_MS || 18000);
const IMAGE_FETCH_TIMEOUT_MS = Number(process.env.FOLIO_IMAGE_TIMEOUT_MS || 15000);
const JINA_READER_ENABLED = process.env.FOLIO_JINA_READER !== '0';
const JINA_BASE_URL = String(process.env.FOLIO_JINA_BASE_URL || 'https://r.jina.ai').replace(/\/+$/, '');
const JINA_KEY = String(process.env.FOLIO_JINA_KEY || '');
let lastJinaError = '';
// 伴读问答走 OpenAI 兼容接口（默认本机 Magpie 网关），可用环境变量覆盖成任意自建端点。
// 密钥只从环境变量读取，绝不回显到日志或 API 响应。
const AI_BASE_URL = String(process.env.FOLIO_AI_BASE_URL || 'http://127.0.0.1:3425/v1').replace(/\/+$/, '');
const AI_MODEL = String(process.env.FOLIO_AI_MODEL || 'clinepass/cline-pass/deepseek-v4.1-flash');
const AI_KEY = String(process.env.FOLIO_AI_KEY || process.env.MAGPIE_GATEWAY_KEY || '');
const AI_TIMEOUT_MS = Number(process.env.FOLIO_AI_TIMEOUT_MS || 60000);
const AI_FALLBACK_ENABLED = process.env.FOLIO_AI_FALLBACK !== '0';
const AI_MODEL_CACHE_FILE = path.join(DATA_DIR, 'ai-model.local.json');

// 所有本机 JSON 数据仓统一走「临时文件 + 重命名」原子写，
// 避免进程在写目标文件中途退出留下半截 JSON，导致下次读取时整仓数据被判为无效。
function atomicWriteFile(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

function loadAiWorkingModel() {
  try {
    return String(JSON.parse(fs.readFileSync(AI_MODEL_CACHE_FILE, 'utf8'))?.model || '');
  } catch {
    return '';
  }
}

function saveAiWorkingModel(model) {
  try {
    atomicWriteFile(
      AI_MODEL_CACHE_FILE,
      JSON.stringify({ model, updatedAt: new Date().toISOString() }, null, 2)
    );
  } catch {
    // 落盘失败不影响本次回答
  }
}

let aiWorkingModel = loadAiWorkingModel();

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

// 所有外网请求都必须带超时，避免某平台风控长挂导致整批导入卡死。
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`抓取超时（${Math.round(timeoutMs / 1000)}s）：${new URL(String(url)).hostname}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  atomicWriteFile(DATA_FILE, '[]');
}

const DEFAULT_SOURCES_CONFIG = {
  xiaohongshu: {
    connected: false,
    mode: 'cookie',
    accountHint: '',
    userId: '',
    cookie: '',
    updatedAt: '',
  },
  x_thread: {
    connected: true,
    mode: 'fxtwitter_public',
    accountHint: '公开推文直抓已就绪',
    userId: '',
    bearerToken: '',
    cookie: '',
    updatedAt: '',
  },
  wechat: {
    connected: true,
    mode: 'link_proxy',
    accountHint: '公众号直抓 + 防盗链图片代理',
    rssUrls: '',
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
  atomicWriteFile(SOURCES_FILE, JSON.stringify(cfg, null, 2));
}

// 阅读状态（高亮批注 + 进度）与正文分仓存储，浏览器刷新/换设备同源加载时可恢复。
function loadAppState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      initialized: true,
      notes: Array.isArray(parsed?.notes) ? parsed.notes.slice(0, 500) : [],
      progress:
        parsed?.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      updatedAt: parsed?.updatedAt || '',
    };
  } catch {
    return null;
  }
}

function saveAppState(body) {
  const notes = Array.isArray(body?.notes) ? body.notes.slice(0, 500) : [];
  const progress =
    body?.progress && typeof body.progress === 'object' ? body.progress : {};
  const state = {
    notes: notes.map((n) => ({
      id: String(n?.id || '').slice(0, 80),
      docId: String(n?.docId || '').slice(0, 120),
      docTitle: String(n?.docTitle || '').slice(0, 240),
      source: String(n?.source || '').slice(0, 40),
      blockId: String(n?.blockId || '').slice(0, 120),
      excerpt: String(n?.excerpt || '').slice(0, 2000),
      note: typeof n?.note === 'string' ? n.note.slice(0, 2000) : undefined,
      aiAnswer: typeof n?.aiAnswer === 'string' ? n.aiAnswer.slice(0, 4000) : undefined,
      createdAt: String(n?.createdAt || '').slice(0, 40),
    })),
    progress: Object.fromEntries(
      Object.entries(progress)
        .slice(0, 500)
        .map(([id, value]) => [
          String(id).slice(0, 120),
          {
            progress: Math.max(0, Math.min(100, Math.round(Number(value?.progress) || 0))),
            status: ['unread', 'reading', 'digested'].includes(value?.status)
              ? value.status
              : 'unread',
          },
        ])
    ),
    updatedAt: new Date().toISOString(),
  };
  atomicWriteFile(STATE_FILE, JSON.stringify(state, null, 2));
  return state;
}

// 导入明细日志单独落盘，刷新/换浏览器后「引擎与日志」页仍可回看。
function loadIngestLogs() {
  try {
    if (!fs.existsSync(LOGS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.slice(0, 30) : [];
  } catch {
    return [];
  }
}

function appendIngestLog(entry) {
  const log = {
    id: String(entry?.id || `log-${Date.now()}`).slice(0, 80),
    kind: ['url', 'pdf', 'text', 'sync'].includes(entry?.kind) ? entry.kind : 'url',
    title: String(entry?.title || '').slice(0, 240),
    target: String(entry?.target || '').slice(0, 120),
    status: ['success', 'error'].includes(entry?.status) ? entry.status : 'success',
    detail: String(entry?.detail || '').slice(0, 800),
    docId: entry?.docId ? String(entry.docId).slice(0, 120) : undefined,
    createdAt: String(entry?.createdAt || '').slice(0, 40),
  };
  const next = [log, ...loadIngestLogs().filter((l) => l?.id !== log.id)].slice(0, 30);
  atomicWriteFile(LOGS_FILE, JSON.stringify(next, null, 2));
  return log;
}

// 每次 AI 增量提炼的结果按板块留存版本，支持「v1.1 → v1.2 新增了哪些认知」的对比。
function loadSynthesisHistory() {
  try {
    if (!fs.existsSync(SYNTHESES_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SYNTHESES_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function appendSynthesisHistory(synthesis) {
  const collectionId = String(synthesis?.collectionId || '');
  if (!collectionId) return [];
  const history = loadSynthesisHistory();
  const entry = {
    version: String(synthesis.version || 'v1.0'),
    modelLabel: String(synthesis.modelLabel || ''),
    updatedAt: String(synthesis.updatedAt || ''),
    synthesizedDocCount: Number(synthesis.synthesizedDocCount) || 0,
    coreMentalModel: String(synthesis.coreMentalModel || ''),
    pillars: (Array.isArray(synthesis.pillars) ? synthesis.pillars : []).map((p) => ({
      title: String(p?.title || ''),
      summary: String(p?.summary || ''),
      keyPoints: Array.isArray(p?.keyPoints) ? p.keyPoints.map((k) => String(k)) : [],
      citedDocIds: Array.isArray(p?.citedDocIds) ? p.citedDocIds.map((id) => String(id)) : [],
    })),
    pitfalls: (Array.isArray(synthesis.pitfalls) ? synthesis.pitfalls : []).map((p) => String(p)),
    openQuestions: (Array.isArray(synthesis.openQuestions) ? synthesis.openQuestions : []).map((q) => String(q)),
    savedAt: new Date().toISOString(),
  };
  const prev = Array.isArray(history[collectionId]) ? history[collectionId] : [];
  const versions = [entry, ...prev.filter((v) => v?.version !== entry.version)].slice(0, 12);
  history[collectionId] = versions;
  atomicWriteFile(SYNTHESES_FILE, JSON.stringify(history, null, 2));
  return versions;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 单文件、零外部依赖的静态知识页：可直接分享 / 归档 / 打印。
function buildCollectionExportHtml({ collectionName, collectionDescription, synthesis, documents, versions }) {
  const e = escapeHtml;
  const now = new Date().toLocaleString('zh-CN', { hour12: false });
  const docs = Array.isArray(documents) ? documents.slice(0, 60) : [];
  const docUrls = new Map(docs.map((d) => [String(d?.id || ''), String(d?.originalUrl || '')]));
  const pillars = Array.isArray(synthesis?.pillars) ? synthesis.pillars : [];
  const asList = (items) =>
    items.length
      ? `<ul>${items.map((i) => `<li>${e(i)}</li>`).join('')}</ul>`
      : '<p class="muted">暂无</p>';

  const pillarHtml = pillars
    .map((p) => {
      const cites = (Array.isArray(p?.citedDocIds) ? p.citedDocIds : [])
        .map((id) => docUrls.get(String(id)))
        .filter((u) => /^https?:\/\//i.test(u || ''));
      return `<article class="card"><h3>${e(p?.title)}</h3><p>${e(p?.summary)}</p>${asList(
        Array.isArray(p?.keyPoints) ? p.keyPoints.map((k) => String(k)) : []
      )}${
        cites.length
          ? `<div class="cites">${cites
              .map((u) => `<a href="${e(u)}" target="_blank" rel="noopener">原文溯源 ↗</a>`)
              .join('')}</div>`
          : ''
      }</article>`;
    })
    .join('');

  const versionHtml = versions
    .map(
      (v) =>
        `<article class="card"><div class="vhead"><strong>${e(v?.version)}</strong><span>${e(v?.modelLabel)} · ${e(v?.updatedAt)} · ${Number(v?.synthesizedDocCount) || 0} 篇</span></div><p>${e(v?.coreMentalModel)}</p>${asList(
          (Array.isArray(v?.pillars) ? v.pillars : []).map((p) => String(p?.title || ''))
        )}</article>`
    )
    .join('');

  const docsHtml = docs
    .map(
      (d) =>
        `<li><a href="${e(d?.originalUrl)}" target="_blank" rel="noopener">${e(d?.title)}</a><span>${e(d?.author)} · ${e(d?.source)}</span></li>`
    )
    .join('');

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${e(collectionName)} · Folio 作岩居知识体系</title>
<style>
  :root { --bg:#F9F7F2; --ink:#141210; --muted:#8A8379; --accent:#C45A3B; --line:#E5DED0; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.85 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif; }
  .wrap { max-width:760px; margin:0 auto; padding:48px 24px 80px; }
  header { border-bottom:1px solid var(--line); padding-bottom:26px; margin-bottom:34px; }
  .kicker { font-size:12px; letter-spacing:.16em; color:var(--accent); text-transform:uppercase; }
  h1 { font:700 38px/1.3 Georgia,"Noto Serif SC",serif; margin:12px 0 8px; }
  .desc { color:var(--muted); font-size:14px; margin:0; }
  .meta { color:var(--muted); font-size:12px; margin-top:14px; }
  h2 { font:700 23px/1.4 Georgia,"Noto Serif SC",serif; margin:44px 0 16px; padding-left:12px; border-left:3px solid var(--accent); }
  h3 { font:600 17px/1.5 Georgia,"Noto Serif SC",serif; margin:0 0 8px; }
  p { margin:0 0 12px; }
  .muted { color:var(--muted); font-size:13px; }
  .lead { font-size:16px; line-height:1.95; }
  ul { margin:8px 0 0; padding-left:20px; } li { margin-bottom:6px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:12px; padding:18px 20px; margin-bottom:12px; }
  .vhead { display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:10px; }
  .vhead strong { color:var(--accent); } .vhead span { color:var(--muted); font-size:12px; }
  .cites { margin-top:10px; display:flex; gap:12px; flex-wrap:wrap; }
  a { color:var(--accent); text-decoration:none; } a:hover { text-decoration:underline; }
  .docs li { display:flex; justify-content:space-between; gap:14px; border-bottom:1px solid var(--line); padding:9px 0; }
  .docs span { color:var(--muted); font-size:12px; white-space:nowrap; }
  footer { margin-top:56px; border-top:1px solid var(--line); padding-top:18px; color:var(--muted); font-size:12px; }
  @media (max-width:600px) { .wrap { padding:28px 16px 60px; } h1 { font-size:29px; } .docs li { flex-direction:column; gap:2px; } }
  @media print { body { background:#fff; } .card { break-inside:avoid; } }
</style></head><body><div class="wrap">
<header><div class="kicker">Folio · 作岩居 / 知识体系导出</div>
<h1>${e(collectionName || '未命名板块')}</h1>
<p class="desc">${e(collectionDescription || '')}</p>
<p class="meta">生成于 ${e(now)} · 当前版本 ${e(synthesis?.version || '未提炼')} · 收录 ${docs.length} 篇 · 历史 ${versions.length} 版</p></header>
<h2>核心认知框架</h2>
<p class="lead">${e(synthesis?.coreMentalModel || '该板块尚未生成 AI 知识体系，可在 App 内点「增量提炼」。')}</p>
<h2>演进脉络（${pillars.length}）</h2>${pillarHtml || '<p class="muted">暂无脉络</p>'}
<h2>高频踩坑与开放问题</h2>
<div class="card"><h3>踩坑</h3>${asList(Array.isArray(synthesis?.pitfalls) ? synthesis.pitfalls.map(String) : [])}<h3 style="margin-top:16px">开放问题</h3>${asList(Array.isArray(synthesis?.openQuestions) ? synthesis.openQuestions.map(String) : [])}</div>
<h2>版本历史（${versions.length}）</h2>${versionHtml || '<p class="muted">暂无留档版本</p>'}
<h2>收录全文（${docs.length}）</h2><ul class="docs">${docsHtml || '<li class="muted">暂无收录</li>'}</ul>
<footer>由 Folio · 作岩居本地引擎导出 · 单文件静态页，链接指向原始收藏来源。</footer>
</div></body></html>`;
}

function exportCollection(body) {
  const collectionId = String(body?.collectionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  if (!collectionId) throw new Error('缺少板块 id');
  const documents = (Array.isArray(body?.documents) ? body.documents : [])
    .slice(0, 60)
    .map((d) => ({
      id: String(d?.id || '').slice(0, 120),
      title: String(d?.title || '').slice(0, 240),
      subtitle: String(d?.subtitle || '').slice(0, 300),
      author: String(d?.author || '').slice(0, 120),
      source: String(d?.source || '').slice(0, 40),
      originalUrl: /^https?:\/\//i.test(String(d?.originalUrl || ''))
        ? String(d.originalUrl).slice(0, 600)
        : '',
    }));
  const history = loadSynthesisHistory();
  const versions = Array.isArray(history[collectionId]) ? history[collectionId] : [];
  const html = buildCollectionExportHtml({
    collectionName: String(body?.collectionName || '').slice(0, 120),
    collectionDescription: String(body?.collectionDescription || '').slice(0, 300),
    synthesis: body?.synthesis && typeof body.synthesis === 'object' ? body.synthesis : null,
    documents,
    versions,
  });
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
  const filename = `folio-${collectionId}-${stamp}.html`;
  atomicWriteFile(path.join(EXPORTS_DIR, filename), html);
  return { filename, relativePath: `exports/${filename}`, url: `/api/export-file?name=${encodeURIComponent(filename)}` };
}

function parseRssUrls(raw = '') {
  return [...new Set(
    String(raw || '')
      .split(/[\r\n]+/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\//i.test(s))
  )].slice(0, 5);
}

function getSanitizedSourcesStatus() {
  const cfg = loadSourcesConfig();
  const wechatRss = parseRssUrls(cfg.wechat.rssUrls);
  return {
    xiaohongshu: {
      id: 'xiaohongshu',
      connected: Boolean(cfg.xiaohongshu.connected || cfg.xiaohongshu.cookie),
      mode: cfg.xiaohongshu.mode,
      accountHint:
        cfg.xiaohongshu.accountHint ||
        (cfg.xiaohongshu.cookie ? '本机已绑定小红书会话 Cookie' : '未绑定登录态（支持口令快录）'),
      hasCredential: Boolean(cfg.xiaohongshu.cookie),
      userId: cfg.xiaohongshu.userId || '',
      updatedAt: cfg.xiaohongshu.updatedAt || '',
    },
    x_thread: {
      id: 'x_thread',
      connected: Boolean(cfg.x_thread.connected || cfg.x_thread.bearerToken || cfg.x_thread.cookie),
      mode: cfg.x_thread.mode,
      accountHint:
        cfg.x_thread.accountHint ||
        (cfg.x_thread.bearerToken
          ? '已配置 X API v2 Bearer Token（支持书签同步）'
          : cfg.x_thread.cookie
          ? '已绑定 X 书签会话 + FxTwitter 直抓'
          : 'FxTwitter 公开直抓已就绪'),
      hasCredential: Boolean(cfg.x_thread.bearerToken || cfg.x_thread.cookie),
      userId: cfg.x_thread.userId || '',
      updatedAt: cfg.x_thread.updatedAt || '',
    },
    wechat: {
      id: 'wechat',
      connected: Boolean(cfg.wechat.connected || wechatRss.length > 0),
      mode: cfg.wechat.mode,
      accountHint:
        cfg.wechat.accountHint ||
        (wechatRss.length > 0
          ? `已配置 ${wechatRss.length} 个公众号 RSS 订阅源`
          : '公众号链接直抓 + 防盗链图片代理'),
      hasCredential: Boolean(cfg.wechat.cookie || cfg.wechat.bearerToken),
      hasRss: wechatRss.length > 0,
      rssCount: wechatRss.length,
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
  atomicWriteFile(DATA_FILE, JSON.stringify(docs, null, 2));
}

function canonicalDocUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  const xm = s.match(/^(https?:\/\/(?:x\.com|twitter\.com)\/[^/?#]+\/status\/\d+)/i);
  return xm?.[1] ? xm[1] : s;
}

function upsertDoc(doc) {
  const existing = loadSavedDocs();
  const normUrl = canonicalDocUrl(doc.originalUrl);
  const normDoc = normUrl !== doc.originalUrl ? { ...doc, originalUrl: normUrl } : doc;
  // 同一原链接（或同一 X statusId）重复收录时复用旧 id 与阅读状态，避免笔记/进度指向失效的文档。
  const sameUrl = existing.find((d) => canonicalDocUrl(d.originalUrl) === normUrl);
  const finalDoc = sameUrl
    ? {
        ...normDoc,
        id: sameUrl.id,
        progress: sameUrl.progress ?? normDoc.progress,
        status: sameUrl.status ?? normDoc.status,
      }
    : normDoc;
  const filtered = existing.filter(
    (d) => d.id !== finalDoc.id && canonicalDocUrl(d.originalUrl) !== normUrl
  );
  const next = [finalDoc, ...filtered];
  saveDocs(next);
  return finalDoc;
}

function updateSavedDoc(docId, patch = {}) {
  const existing = loadSavedDocs();
  const idx = existing.findIndex((d) => d.id === docId);
  if (idx === -1) return null;
  const curr = existing[idx];
  const nextCollectionId =
    typeof patch.collectionId === 'string' && patch.collectionId.trim()
      ? patch.collectionId.trim()
      : curr.collectionId;
  const nextTopic = COLLECTION_NAMES[nextCollectionId] || curr.topic;
  const updated = {
    ...curr,
    collectionId: nextCollectionId,
    topic: nextTopic,
    ...(typeof patch.title === 'string' && patch.title.trim() ? { title: patch.title.trim() } : {}),
    ...(Array.isArray(patch.tags) ? { tags: patch.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8) } : {}),
    ...(patch.status === 'unread' || patch.status === 'reading' || patch.status === 'digested'
      ? { status: patch.status }
      : {}),
    ...(typeof patch.progress === 'number' && Number.isFinite(patch.progress)
      ? { progress: Math.max(0, Math.min(100, Math.round(patch.progress))) }
      : {}),
  };
  existing[idx] = updated;
  saveDocs(existing);
  return updated;
}

function deleteSavedDoc(docId) {
  const existing = loadSavedDocs();
  const next = existing.filter((d) => d.id !== docId);
  if (next.length === existing.length) return { deleted: false, count: existing.length };
  saveDocs(next);
  const state = loadAppState();
  if (state && state.progress && docId in state.progress) {
    const nextProgress = { ...state.progress };
    delete nextProgress[docId];
    saveAppState({ notes: state.notes, progress: nextProgress });
  }
  return { deleted: true, count: next.length };
}

const NAMED_HTML_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', sbquo: '‚', bdquo: '„',
  mdash: '—', ndash: '–', horbar: '―', hellip: '…', middot: '·', bull: '•',
  copy: '©', reg: '®', trade: '™', times: '×', divide: '÷', plusmn: '±',
  deg: '°', euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶',
  laquo: '«', raquo: '»', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', sigma: 'σ', pi: 'π', ne: '≠', le: '≤', ge: '≥',
};

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]{1,12});/gi, (whole, name) =>
      Object.hasOwn(NAMED_HTML_ENTITIES, name.toLowerCase())
        ? NAMED_HTML_ENTITIES[name.toLowerCase()]
        : whole
    );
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
  'col-ai-dev': 'ai开发',
  'col-interview': '面经',
  'col-reflections': '随想与经验',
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
    // 标题、图片、代码块不是「30 秒速览」要点，过去会把 heading 当第一条 tldr。
    if (['heading', 'figure', 'hero_gallery', 'code', 'key_table'].includes(b.type)) continue;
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
    const res = await fetchWithTimeout(mcpCfg.endpointUrl, {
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

// ---------------------------------------------------------------------------
// 反爬墙识别 + Jina Reader 公开读取兜底 + 入库前质量闸门
// ---------------------------------------------------------------------------

const BLOCKED_PAGE_RULES = [
  { re: /环境异常|完成验证后即可继续访问|wappoc_appmsgcaptcha|去验证/, label: '微信环境异常 / 验证码墙' },
  { re: /访问过于频繁|操作频繁|请稍后再试|系统繁忙|请求过于频繁/, label: '平台频控' },
  { re: /登录后查看|登录后可查看|请先登录|扫码登录|当前笔记暂时无法浏览|内容暂时无法查看/, label: '登录墙' },
  { re: /Just a moment|Checking your browser|cf-challenge|Enable JavaScript and cookies/, label: 'Cloudflare 人机验证' },
];

function describeBlockedPage(text = '') {
  return BLOCKED_PAGE_RULES.find((rule) => rule.re.test(text))?.label || '';
}

function parseJinaReaderText(text) {
  const title = (text.match(/^Title:\s*(.+)$/m) || [])[1]?.trim() || '';
  const mdStart = text.indexOf('Markdown Content:');
  let md = mdStart >= 0 ? text.slice(mdStart + 'Markdown Content:'.length) : text;
  md = md.replace(/^Warning:.*$/gm, '').trim();
  return { title, md };
}

// r.jina.ai 会把任意公开网页转成干净 Markdown，是博客 / 微信 / 小红书
// 被直抓风控拦截时的合法兜底通道（不需要任何密钥）。
async function tryFetchViaJinaReader(rawUrl, baseOrigin, docId) {
  if (!JINA_READER_ENABLED) return null;
  try {
    const headers = { 'User-Agent': BROWSER_UA, Accept: 'text/plain' };
    if (JINA_KEY) headers.Authorization = `Bearer ${JINA_KEY}`;
    const res = await fetchWithTimeout(
      `${JINA_BASE_URL}/${rawUrl}`,
      { headers },
      30000
    );
    if (!res.ok) {
      lastJinaError = `Reader 通道 HTTP ${res.status}（${JINA_BASE_URL}）`;
      return null;
    }
    const text = await res.text();
    if (text.length < 200) {
      lastJinaError = 'Reader 返回内容过短';
      return null;
    }
    const { title, md } = parseJinaReaderText(text);
    if (!md || describeBlockedPage(md.slice(0, 600))) {
      lastJinaError = 'Reader 返回验证页/空正文';
      return null;
    }
    const blocks = markdownToBlocks(md, baseOrigin, docId);
    if (blocks.length < 2) {
      lastJinaError = 'Reader Markdown 未生成有效内容块';
      return null;
    }
    lastJinaError = '';
    return {
      title: title || new URL(rawUrl).hostname,
      subtitle: '已通过公开 Reader 通道清洗重排为暖纸专栏正文。',
      author: new URL(rawUrl).hostname,
      authorHandle: 'Reader',
      coverImageUrl: makeProxyImageUrl(
        (md.match(/^!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/m) || [])[1] || '',
        baseOrigin
      ),
      blocks,
      hasBilingual: false,
      mediaType: 'essay',
      via: 'reader',
    };
  } catch (err) {
    lastJinaError = `Reader 通道不可达：${err instanceof Error ? err.message : String(err)}`;
    return null;
  }
}

function getReaderStatus() {
  return {
    enabled: JINA_READER_ENABLED,
    baseUrl: JINA_BASE_URL,
    hasKey: Boolean(JINA_KEY),
    lastError: lastJinaError,
  };
}

function assertUsableExtraction(extracted, source) {
  const blocks = extracted?.blocks || [];
  const text = blocks
    .map((b) => b.text || b.zh || b.en || b.code || '')
    .join(' ')
    .trim();
  const blocked = describeBlockedPage(`${extracted?.title || ''} ${extracted?.subtitle || ''} ${text}`);
  const hasImages = blocks.some((b) => b.type === 'figure' || b.type === 'hero_gallery');
  const minLength = source === 'x_thread' ? 16 : source === 'xiaohongshu' ? 30 : 90;
  const platformHint =
    source === 'wechat'
      ? '请在「来源 → 微信」绑定已登录的公众号 Cookie，或改用浏览器插件 / 文本快录导入'
      : source === 'xiaohongshu'
      ? '请在「来源 → 小红书」绑定本机浏览器 Cookie，或改用浏览器插件 / 文本快录导入'
      : '可改用「文本快录」或在「来源 → MCP 引擎」配置 Firecrawl 抓取桥接';
  const readerHint = source === 'blog' && lastJinaError ? `；Reader 兜底：${lastJinaError}` : '';

  if (blocked || blocks.length === 0) {
    throw new Error(
      `未抓到有效正文${blocked ? `（检测到${blocked}）` : ''}：${platformHint}${readerHint}`
    );
  }
  if ((source === 'xiaohongshu' || source === 'x_thread') && hasImages && text.length >= 2) {
    return;
  }
  if (text.length < minLength && !(source === 'xiaohongshu' && hasImages)) {
    throw new Error(
      `未抓到有效正文：${platformHint}${readerHint}`
    );
  }
}

async function fetchWechat(rawUrl, baseOrigin, docId, sourcesCfg) {
  const headers = {
    'User-Agent': BROWSER_UA,
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Referer: 'https://mp.weixin.qq.com/',
  };
  // 前端「来源 → 微信」允许绑定登录态 Cookie，过去直抓没有真正带上它。
  if (sourcesCfg?.wechat?.cookie) headers.Cookie = sourcesCfg.wechat.cookie;

  const res = await fetchWithTimeout(rawUrl, { headers, redirect: 'follow' });
  const html = await res.text();

  // 微信风控页会返回「环境异常」HTML，绝不能把它当正文入库。
  const blocked = describeBlockedPage(html.slice(0, 20000));
  const hasArticleBody = html.includes('id="js_content"') || html.includes('id=\'js_content\'');
  if (blocked || !hasArticleBody) {
    const viaReader = await tryFetchViaJinaReader(rawUrl, baseOrigin, docId);
    if (viaReader) {
      return {
        ...viaReader,
        authorHandle: '微信公众号 · Reader 通道',
        coverImageUrl: viaReader.coverImageUrl || makeProxyImageUrl(extractMetaTag(html, 'og:image'), baseOrigin),
      };
    }
    throw new Error(
      `微信${blocked ? `触发${blocked}` : '未返回正文节点'}：请在「来源 → 微信」绑定已登录 Cookie，或用浏览器插件 / 文本快录导入`
    );
  }

  const titleMatch = html.match(/id=["']activity-name["'][^>]*>([\s\S]*?)<\/h1>/i);
  const authorMatch = html.match(/id=["']js_name["'][^>]*>([\s\S]*?)<\/a>/i);
  const jsStringVar = (name) => {
    const m = html.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
    return m?.[1] ? decodeHtmlEntities(m[1]).trim() : '';
  };
  const title =
    stripTags(titleMatch?.[1] || '') ||
    jsStringVar('msg_title') ||
    extractMetaTag(html, 'og:title') ||
    '微信公众号文章';
  const author =
    stripTags(authorMatch?.[1] || '') || jsStringVar('nickname') || '微信公众号';
  const desc =
    jsStringVar('msg_desc') ||
    extractMetaTag(html, 'og:description') ||
    '已从微信原链接清洗重构为暖纸专栏正文。';
  const coverRaw = jsStringVar('msg_cdn_url') || extractMetaTag(html, 'og:image');

  const contentStart = html.indexOf('id="js_content"');
  let bodyHtml = html;
  if (contentStart !== -1) {
    const slice = html.slice(contentStart, contentStart + 250000);
    const endIdx = slice.indexOf('<script');
    bodyHtml = endIdx !== -1 ? slice.slice(0, endIdx) : slice;
  }

  const blocks = htmlToBlocks(bodyHtml, baseOrigin, docId);
  const textLength = blocks.map((b) => b.text || b.code || '').join('').length;
  if (textLength < 90) {
    const viaReader = await tryFetchViaJinaReader(rawUrl, baseOrigin, docId);
    if (viaReader && viaReader.title !== 'Weixin Official Accounts Platform') {
      return { ...viaReader, author: author === '微信公众号' ? viaReader.author : author };
    }
  }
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

function cleanTweetText(text = '') {
  return String(text)
    .replace(/https?:\/\/t\.co\/[A-Za-z0-9_]+\s*$/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// 主用 FxTwitter 公开 API，备用 VxTwitter 公开 API，两个都不需要登录态。
async function fetchTweetFromPublicApi(user, statusId) {
  try {
    const fx = await fetchWithTimeout(
      `https://api.fxtwitter.com/${user}/status/${statusId}`,
      { headers: { 'User-Agent': 'FolioReader/0.3' } }
    );
    if (fx.ok) {
      const tweet = (await fx.json())?.tweet;
      if (tweet?.text) return { tweet, via: 'FxTwitter' };
    }
  } catch {
    // 落到底备用镜像
  }
  try {
    const vx = await fetchWithTimeout(
      `https://api.vxtwitter.com/${user}/status/${statusId}`,
      { headers: { 'User-Agent': 'FolioReader/0.3' } }
    );
    if (!vx.ok) return null;
    const j = await vx.json();
    if (!j?.text) return null;
    return {
      via: 'VxTwitter',
      tweet: {
        id: statusId,
        text: j.text,
        created_at: j.date,
        author: { name: j.user_name, screen_name: j.user_screen_name || user },
        media: { photos: (j.mediaURLs || []).map((url) => ({ url })) },
        replying_to: null,
        replying_to_status: null,
      },
    };
  } catch {
    return null;
  }
}

// 若当前推文是同作者自回复串中的一环，沿 replying_to_status 向上拼接真实 Thread。
async function collectThreadChain(first, user) {
  const chain = [first];
  const seen = new Set([String(first.id || '')]);
  let current = first;
  for (let i = 0; i < 8; i++) {
    const parentId = current.replying_to_status;
    const parentAuthor = current.replying_to;
    if (!parentId || String(parentAuthor || '').toLowerCase() !== String(user).toLowerCase()) break;
    if (seen.has(String(parentId))) break;
    seen.add(String(parentId));
    const parent = await fetchTweetFromPublicApi(user, parentId);
    if (!parent?.tweet?.text) break;
    chain.unshift(parent.tweet);
    current = parent.tweet;
  }
  return chain;
}

function extractXArticleBlocks(article, docId, resolveImageUrl) {
  const rawBlocks = Array.isArray(article?.content?.blocks) ? article.content.blocks : [];
  const entityMap = new Map();
  const rawEntityMap = article?.content?.entityMap;
  if (Array.isArray(rawEntityMap)) {
    rawEntityMap.forEach((entry) => {
      if (entry && entry.key != null) entityMap.set(String(entry.key), entry.value || entry);
    });
  } else if (rawEntityMap && typeof rawEntityMap === 'object') {
    Object.entries(rawEntityMap).forEach(([k, v]) => entityMap.set(String(k), v?.value || v));
  }

  const mediaMap = new Map();
  const rawMedia = Array.isArray(article?.media_entities)
    ? article.media_entities
    : article?.media_entities && typeof article.media_entities === 'object'
      ? Object.values(article.media_entities)
      : [];
  rawMedia.forEach((m) => {
    const id = m?.media_id ?? m?.id;
    const url = m?.media_info?.original_img_url || m?.url;
    if (id != null && url) mediaMap.set(String(id), url);
  });

  const coverUrl = article?.cover_media?.media_info?.original_img_url || '';
  const blocks = [];
  const seenImg = new Set();
  let orderedIdx = 0;
  let seq = 0;

  rawBlocks.forEach((ab) => {
    const type = String(ab?.type || 'unstyled');
    const txt = String(ab?.text || '').trim();
    if (type !== 'ordered-list-item') orderedIdx = 0;

    if (type === 'atomic') {
      const rangeKey = ab?.entityRanges?.[0]?.key;
      const entity = rangeKey != null ? entityMap.get(String(rangeKey)) : null;
      if (!entity) return;
      const eType = String(entity.type || '').toUpperCase();
      const data = entity.data || {};
      if (eType === 'MEDIA') {
        (data.mediaItems || []).forEach((item) => {
          const url = mediaMap.get(String(item?.mediaId));
          if (url && !seenImg.has(url)) {
            seenImg.add(url);
            blocks.push({
              id: `${docId}-art-img-${seq++}`,
              type: 'figure',
              imageUrl: resolveImageUrl(url),
              caption: String(item?.caption || '').trim(),
            });
          }
        });
      } else if (eType === 'MARKDOWN') {
        const md = String(data.markdown || '').trim();
        if (!md) return;
        const fence = md.match(/^```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```$/);
        if (fence) {
          blocks.push({
            id: `${docId}-art-code-${seq++}`,
            type: 'code',
            language: fence[1] || 'text',
            code: fence[2].replace(/\n$/, ''),
          });
        } else {
          blocks.push({ id: `${docId}-art-md-${seq++}`, type: 'paragraph', text: md });
        }
      } else if (eType === 'LATEX') {
        const latex = String(data.latex || data.formula || data.text || '').trim();
        if (latex) {
          blocks.push({ id: `${docId}-art-tex-${seq++}`, type: 'formula', latex, explanation: '' });
        }
      }
      return;
    }

    if (!txt) return;
    if (type === 'header-one') {
      blocks.push({ id: `${docId}-art-h-${seq++}`, type: 'heading', level: 2, text: txt });
    } else if (type === 'header-two' || type === 'header-three') {
      blocks.push({ id: `${docId}-art-h-${seq++}`, type: 'heading', level: 3, text: txt });
    } else if (type === 'blockquote') {
      blocks.push({ id: `${docId}-art-q-${seq++}`, type: 'quote', text: txt });
    } else if (type === 'unordered-list-item') {
      blocks.push({ id: `${docId}-art-p-${seq++}`, type: 'paragraph', text: `• ${txt}` });
    } else if (type === 'ordered-list-item') {
      orderedIdx += 1;
      blocks.push({ id: `${docId}-art-p-${seq++}`, type: 'paragraph', text: `${orderedIdx}. ${txt}` });
    } else {
      blocks.push({ id: `${docId}-art-p-${seq++}`, type: 'paragraph', text: txt });
    }
  });

  if (coverUrl && !seenImg.has(coverUrl)) {
    seenImg.add(coverUrl);
    blocks.unshift({
      id: `${docId}-art-cover`,
      type: 'figure',
      imageUrl: resolveImageUrl(coverUrl),
      caption: article?.title ? `${String(article.title).trim()}（封面图）` : '文章封面',
    });
  }

  return {
    blocks,
    coverImageUrl: coverUrl ? resolveImageUrl(coverUrl) : undefined,
    imageCount: seenImg.size,
  };
}

async function fetchXThread(rawUrl, baseOrigin, docId) {
  const m = rawUrl.match(/(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i);
  if (!m) {
    throw new Error('请提供包含 /status/数字 的 X 推文链接');
  }
  const [, user, statusId] = m;
  const result = await fetchTweetFromPublicApi(user, statusId);
  if (!result) {
    throw new Error('X 公开推文接口（FxTwitter / VxTwitter）均不可用，请检查网络或改用文本快录');
  }
  const { tweet, via } = result;
  const chain = await collectThreadChain(tweet, user);
  const articleTweet = chain.find((t) => Array.isArray(t.article?.content?.blocks) && t.article.content.blocks.length > 0);
  const hasArticle = Boolean(articleTweet);

  let blocks = [];
  let coverImageUrl;
  let articleImageCount = 0;
  let firstParagraph = '';
  const seenUrl = new Set();

  if (hasArticle) {
    const artRes = extractXArticleBlocks(
      articleTweet.article,
      docId,
      (u) => makeProxyImageUrl(u, baseOrigin) || u
    );
    blocks = artRes.blocks;
    coverImageUrl = artRes.coverImageUrl;
    articleImageCount = artRes.imageCount;
    firstParagraph = blocks.find((b) => b.type === 'paragraph')?.text || '';
    blocks.forEach((b) => {
      if (b.type === 'figure' && b.imageUrl) seenUrl.add(b.imageUrl);
    });
  } else {
    const steps = [];
    chain.forEach((t) => {
      const paragraphs = String(t.text || '')
        .split(/\n{2,}/)
        .map(cleanTweetText)
        .filter(Boolean);
      paragraphs.forEach((p) => {
        steps.push({
          text: p,
          timestamp: t.created_at ? String(t.created_at).slice(0, 16) : 'X 推文段落',
        });
      });
    });
    firstParagraph = steps[0]?.text || '';
    blocks = steps.map((step, i) => ({
      id: `${docId}-t-${i}`,
      type: 'thread_step',
      index: i + 1,
      total: steps.length,
      timestamp: step.timestamp,
      text: step.text,
    }));
  }

  const photos = [];
  chain.forEach((t) => {
    (t.media?.photos || []).forEach((ph) => {
      if (ph?.url && !seenUrl.has(ph.url)) {
        const proxied = makeProxyImageUrl(ph.url, baseOrigin);
        if (proxied && !seenUrl.has(proxied)) {
          seenUrl.add(ph.url);
          seenUrl.add(proxied);
          photos.push({ url: ph.url, altText: ph.altText });
        }
      }
    });
    (t.media?.videos || []).forEach((v) => {
      if (v?.thumbnail_url && !seenUrl.has(v.thumbnail_url)) {
        const proxied = makeProxyImageUrl(v.thumbnail_url, baseOrigin);
        if (proxied && !seenUrl.has(proxied)) {
          seenUrl.add(v.thumbnail_url);
          seenUrl.add(proxied);
          photos.push({ url: v.thumbnail_url, altText: '推文视频封面' });
        }
      }
    });
  });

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

  const quote = chain[chain.length - 1]?.quote;
  if (quote?.text) {
    blocks.push({
      id: `${docId}-quote`,
      type: 'quote',
      text: cleanTweetText(quote.text),
      attribution: `引用自 @${quote.author?.screen_name || 'author'}`,
    });
  }

  const totalImages = articleImageCount + photos.length;
  const articleTitle = String(articleTweet?.article?.title || tweet.article?.title || '').trim();
  const firstLine = (articleTitle || firstParagraph || tweet.text || '').slice(0, 56);
  const title = firstLine.length >= 56 && !articleTitle ? `${firstLine}…` : firstLine || `@${user} 的 X 笔记`;

  return {
    title,
    subtitle: `已通过 ${via} 公开接口提取${hasArticle ? '图文长文' : chain.length > 1 ? `并拼接 ${chain.length} 条同串推文` : '正文'}${
      totalImages ? `与 ${totalImages} 张原图` : ''
    }。`,
    author: tweet.author?.name || `@${user}`,
    authorHandle: `@${tweet.author?.screen_name || user}`,
    coverImageUrl,
    blocks,
    hasBilingual: false,
    mediaType: hasArticle ? 'essay' : 'thread',
    via,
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

  const res = await fetchWithTimeout(rawUrl, { headers, redirect: 'follow' });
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

  const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
  if (stateMatch?.[1]) {
    try {
      const cleanedJson = stateMatch[1]
        .trim()
        .replace(/;\s*$/, '')
        .replace(/:\s*undefined/g, ':null');
      const state = JSON.parse(cleanedJson);
      const noteMap = state?.note?.noteDetailMap || {};
      const noteId = /\/explore\/([0-9a-f]+)/i.exec(rawUrl)?.[1] || Object.keys(noteMap)[0];
      const note = noteId ? noteMap[noteId]?.note : null;
      if (note) {
        if (note.desc) noteDesc = note.desc;
        if (note.user?.nickname) author = note.user.nickname;
        if (Array.isArray(note.imageList)) {
          note.imageList.forEach((img) => {
            const u =
              img.urlDefault ||
              img.urlPre ||
              img.url ||
              (Array.isArray(img.infoList)
                ? img.infoList.find((info) => info.url && /WB_PRV|WB_DFT/i.test(info.imageScene || ''))?.url
                : '');
            if (u && !imageUrls.includes(u)) imageUrls.push(u);
          });
        }
      }
    } catch {
      // 回退到 og meta
    }
  }

  const blocked = describeBlockedPage(html.slice(0, 20000));
  if (blocked || (!title && !noteDesc)) {
    const viaReader = await tryFetchViaJinaReader(rawUrl, baseOrigin, docId);
    if (viaReader) {
      return {
        ...viaReader,
        authorHandle: '小红书收藏 · Reader 通道',
        mediaType: 'gallery_post',
      };
    }
    throw new Error(
      `小红书${blocked ? `触发${blocked}` : '触发登录墙'}：请在「来源 → 小红书」绑定本机浏览器 Cookie，或改用浏览器插件 /「文本快录」导入`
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
  const apiRes = await fetchWithTimeout(`https://export.arxiv.org/api/query?id_list=${arxivId}`, {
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
    const ar5ivRes = await fetchWithTimeout(
      `https://ar5iv.labs.arxiv.org/html/${arxivId}`,
      { headers: { 'User-Agent': BROWSER_UA } },
      25000
    );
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

  const res = await fetchWithTimeout(rawUrl, {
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
  if (blocks.length < 3) {
    const readerResult = await tryFetchViaJinaReader(rawUrl, baseOrigin, docId);
    if (readerResult) return readerResult;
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


async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function buildDocument({ extracted, source, url, docId, collectionId, tag = '真实导入' }) {
  const inferred = inferCollectionId(`${extracted.title} ${extracted.subtitle}`, source);
  const finalCollectionId = collectionId || inferred.collectionId;
  const topic = COLLECTION_NAMES[finalCollectionId] || inferred.topic;
  const accountLabels = {
    xiaohongshu: `小红书 · ${topic}`,
    x_thread: `X 书签 · ${topic}`,
    wechat: `微信收藏 · ${topic}`,
    blog: `网页博客 · ${topic}`,
    arxiv: `arXiv · ${topic}`,
  };
  return {
    id: docId,
    collectionId: finalCollectionId,
    title: extracted.title,
    subtitle: extracted.subtitle,
    source,
    sourceAccountLabel: accountLabels[source] || `收录 · ${topic}`,
    originalUrl: url,
    author: extracted.author,
    authorHandle: extracted.authorHandle,
    savedAt: '刚刚导入',
    readingMinutes: estimateReadingMinutes(extracted.blocks),
    topic,
    tags: [topic, tag],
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
    extracted = await fetchWechat(url, baseOrigin, docId, sourcesCfg);
  } else if (source === 'x_thread') {
    extracted = await fetchXThread(url, baseOrigin, docId);
  } else if (source === 'xiaohongshu') {
    extracted = await fetchXiaohongshu(url, baseOrigin, docId, sourcesCfg);
  } else if (source === 'arxiv') {
    extracted = await fetchArxiv(url, baseOrigin, docId);
  } else {
    extracted = await fetchWebBlog(url, baseOrigin, docId, sourcesCfg);
  }

  // 入库前的最后一道闸门：验证码页 / 登录墙 / 空正文一律拒绝落盘。
  assertUsableExtraction(extracted, source);

  return upsertDoc(buildDocument({ extracted, source, url, docId, collectionId: preferredCollectionId }));
}

function plainTextToBlocks(text, docId) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const isHeading = line.length < 28 && /^(?:#{1,3}\s|[一二三四五六七八九十\d]+[、.．\s])/.test(line);
      return isHeading
        ? { id: `${docId}-h-${i}`, type: 'heading', level: 2, text: line.replace(/^#+\s*/, '') }
        : { id: `${docId}-p-${i}`, type: 'paragraph', text: line };
    })
    .slice(0, 120);
}

// 浏览器插件通道：复用用户在 PC 浏览器里已经合法的登录态，
// 把页面上抓到的结构化正文 / 原图 URL 交给本地引擎统一转成 Block AST。
// 若 X 推文含 "Show more" 截断或为 X Article，自动通过 FxTwitter 拉取完整未截断全文。
async function ingestClip(payload, baseOrigin) {
  const url = String(payload?.url || '').trim();
  const platform = String(payload?.platform || '').trim();
  const source = ['xiaohongshu', 'x_thread', 'wechat', 'blog', 'arxiv'].includes(platform)
    ? platform
    : url
    ? detectSource(url)
    : 'blog';
  const docId = `live-clip-${source}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const rawTextStr = String(payload?.text || '').trim();
  const rawTitleStr = String(payload?.title || '').trim();
  const looksTruncatedX =
    source === 'x_thread' &&
    /status\/\d+/i.test(url) &&
    (payload?.truncated || /\bShow more\b/i.test(rawTextStr) || /^Article$/i.test(rawTitleStr) || rawTextStr.length < 40);

  if (looksTruncatedX) {
    try {
      const fullX = await fetchXThread(url, baseOrigin, docId);
      const extLinks = Array.isArray(payload?.externalLinks)
        ? payload.externalLinks.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6)
        : [];
      if (extLinks.length > 0 && !fullX.blocks.some((b) => b.type === 'callout')) {
        fullX.blocks.push({
          id: `${docId}-extlinks`,
          type: 'callout',
          title: '关联外部资源与链接',
          items: extLinks,
        });
      }
      return upsertDoc(
        buildDocument({
          extracted: fullX,
          source: 'x_thread',
          url,
          docId,
          collectionId: payload?.collectionId,
          tag: 'X 完整全文',
        })
      );
    } catch {
      // FxTwitter 失败时降级保留下方原 clip 内容
    }
  }

  const images = (Array.isArray(payload?.images) ? payload.images : [])
    .map((u) => String(u || '').trim())
    .filter((u) => /^https?:\/\//i.test(u));
  const proxiedImages = [
    ...new Set(images.map((u) => makeProxyImageUrl(u, baseOrigin)).filter(Boolean)),
  ].slice(0, 9);

  const blocks = [];
  if (source === 'xiaohongshu' && proxiedImages.length > 1) {
    blocks.push({
      id: `${docId}-gallery`,
      type: 'hero_gallery',
      slides: proxiedImages.map((imageUrl, i) => ({
        id: `s-${i}`,
        imageUrl,
        title: `图 ${i + 1} / ${proxiedImages.length}`,
        caption: `原帖高清配图 ${i + 1}（点击全屏放大）`,
      })),
    });
  } else {
    proxiedImages.forEach((imageUrl, i) => {
      blocks.push({ id: `${docId}-img-${i}`, type: 'figure', imageUrl, caption: '' });
    });
  }

  const lines = plainTextToBlocks(String(payload?.text || ''), `${docId}-txt`);
  let textBlocks = lines;
  const rawHtml = String(payload?.html || '');
  if (rawHtml.length > 40) {
    // 图片已经在 images 里单独处理，去掉 html 里的 img 避免重复块。
    const htmlBlocks = htmlToBlocks(rawHtml.replace(/<img[^>]*>/gi, ''), baseOrigin, docId);
    const sum = (list) => list.map((b) => b.text || b.code || '').join('').length;
    if (sum(htmlBlocks) > sum(lines)) textBlocks = htmlBlocks;
  }
  blocks.push(...textBlocks.slice(0, 120));

  if (payload?.quote && typeof payload.quote === 'object' && payload.quote.text) {
    blocks.push({
      id: `${docId}-quote`,
      type: 'quote',
      text: String(payload.quote.text).trim().slice(0, 2000),
      attribution: payload.quote.author ? `引用自 ${String(payload.quote.author).trim()}` : '引用推文',
    });
  }

  const extLinks = Array.isArray(payload?.externalLinks)
    ? payload.externalLinks.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6)
    : [];
  if (extLinks.length > 0) {
    blocks.push({
      id: `${docId}-extlinks`,
      type: 'callout',
      title: '关联外部资源与链接',
      items: extLinks,
    });
  }

  const title = String(payload?.title || '').trim() || lines[0]?.text?.slice(0, 52) || '浏览器收录';
  const firstText = blocks.find((b) => b.text)?.text || '';
  const extracted = {
    title,
    subtitle:
      String(payload?.subtitle || '').trim() ||
      firstText.slice(0, 120) ||
      '已从浏览器登录态页面提取正文并重排为暖纸专栏。',
    author: String(payload?.author || '').trim() || '浏览器收录',
    authorHandle: String(payload?.authorHandle || '').trim() || platform || 'browser-clip',
    coverImageUrl: proxiedImages[0],
    blocks,
    hasBilingual: false,
    mediaType:
      source === 'xiaohongshu'
        ? 'gallery_post'
        : source === 'x_thread'
        ? 'thread'
        : source === 'arxiv'
        ? 'paper'
        : 'essay',
  };

  assertUsableExtraction(extracted, source);
  const finalUrl = /^https?:\/\//i.test(url)
    ? url
    : `https://folio.local/clip/${encodeURIComponent(title)}`;
  const isCardOnlyXhs =
    source === 'xiaohongshu' &&
    rawTextStr.length <= rawTitleStr.length + 15 &&
    proxiedImages.length <= 1;
  return upsertDoc(
    buildDocument({
      extracted,
      source,
      url: finalUrl,
      docId,
      collectionId: payload?.collectionId,
      tag: isCardOnlyXhs ? '仅卡片摘要' : '浏览器插件收录',
    })
  );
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
    // 未带原链接的快录要用唯一 URL，否则 upsertDoc 按 originalUrl 去重会互相覆盖。
    originalUrl: (url && url.trim()) || `https://folio.local/clip/${docId}`,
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

function extractRssLinks(xml = '') {
  const links = [];
  const seen = new Set();
  const pushLink = (raw) => {
    const cleaned = decodeHtmlEntities(
      String(raw || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    ).trim();
    if (/^https?:\/\//i.test(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      links.push(cleaned);
    }
  };
  // RSS 2.0 <item><link>...</link></item>
  for (const m of xml.matchAll(/<item\b[\s\S]*?<link[^>]*>([\s\S]*?)<\/link>[\s\S]*?<\/item>/gi)) {
    pushLink(m[1]);
  }
  // Atom <entry><link href="..."/></entry>
  for (const m of xml.matchAll(/<entry\b[\s\S]*?<link\b[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<\/entry>/gi)) {
    pushLink(m[1]);
  }
  return links;
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (process.env.FOLIO_ALLOW_LOCAL_TEST === '1') return /^https?:$/i.test(u.protocol);
    return /^https?:$/i.test(u.protocol) && !isPrivateHost(u.hostname);
  } catch {
    return false;
  }
}

async function fetchXhsUserMe(cookie) {
  const res = await fetchWithTimeout('https://edith.xiaohongshu.com/api/sns/web/v2/user/me', {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
      Referer: 'https://www.xiaohongshu.com/',
      Origin: 'https://www.xiaohongshu.com',
      Cookie: cookie,
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`小红书接口返回非 JSON（HTTP ${res.status}）`);
  }
  const user = data?.data;
  if (!res.ok || !data?.success || !user || user.guest) {
    throw new Error(data?.msg || '小红书 Cookie 已失效或未登录，请重新从已登录浏览器复制');
  }
  return {
    userId: String(user.user_id || ''),
    nickname: String(user.nickname || '小红书用户'),
  };
}

async function fetchXUserMe(bearerToken) {
  const res = await fetchWithTimeout('https://api.x.com/2/users/me', {
    headers: {
      'User-Agent': 'FolioReader/1.0',
      Authorization: `Bearer ${bearerToken}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.data?.id) {
    const detail = data?.detail || data?.title || `HTTP ${res.status}`;
    throw new Error(`X API v2 鉴权失败（${detail}），请检查 Bearer Token 是否含 users.read 与 bookmark.read 权限`);
  }
  return {
    userId: String(data.data.id),
    username: String(data.data.username || ''),
    name: String(data.data.name || ''),
  };
}

async function testPlatformSource(target) {
  const cfg = loadSourcesConfig();
  const now = new Date().toLocaleTimeString('zh-CN', { hour12: false });

  if (target === 'xiaohongshu') {
    const cookie = cfg.xiaohongshu.cookie;
    if (!cookie) {
      return {
        ok: false,
        message: '尚未绑定小红书 Cookie；请先粘贴 Cookie 并保存，或使用浏览器插件在已登录页面一键收录。',
      };
    }
    const me = await fetchXhsUserMe(cookie);
    cfg.xiaohongshu.connected = true;
    cfg.xiaohongshu.userId = me.userId;
    cfg.xiaohongshu.accountHint = `已登录：${me.nickname}`;
    cfg.xiaohongshu.updatedAt = now;
    saveSourcesConfig(cfg);
    return {
      ok: true,
      userId: me.userId,
      accountHint: cfg.xiaohongshu.accountHint,
      message: `小红书登录态有效：${me.nickname}（ID: ${me.userId}）`,
    };
  }

  if (target === 'x_thread') {
    if (cfg.x_thread.bearerToken) {
      const me = await fetchXUserMe(cfg.x_thread.bearerToken);
      cfg.x_thread.connected = true;
      cfg.x_thread.userId = me.userId;
      cfg.x_thread.accountHint = `X API v2 已连接：@${me.username}`;
      cfg.x_thread.updatedAt = now;
      saveSourcesConfig(cfg);
      return {
        ok: true,
        userId: me.userId,
        accountHint: cfg.x_thread.accountHint,
        message: `X API v2 连通成功：@${me.username}（支持官方书签同步）`,
      };
    }
    const probe = await fetchWithTimeout('https://api.fxtwitter.com/X/status/1', {
      headers: { 'User-Agent': 'FolioReader/1.0' },
    }).catch(() => null);
    const hasAuthCookie =
      cfg.x_thread.cookie.includes('auth_token=') && cfg.x_thread.cookie.includes('ct0=');
    if (probe?.ok) {
      return {
        ok: true,
        message: hasAuthCookie
          ? '公开推文直抓（FxTwitter）正常，且本机已保存 auth_token/ct0 会话。'
          : '公开推文直抓（FxTwitter）可用；如需自动同步私密书签，可填入 X API v2 Bearer Token 或使用浏览器插件。',
      };
    }
    return {
      ok: false,
      message: 'FxTwitter 公开接口当前不可达，且未配置 X API v2 Bearer Token；请检查网络或改用浏览器插件。',
    };
  }

  if (target === 'wechat') {
    const rssList = parseRssUrls(cfg.wechat.rssUrls).filter(isAllowedExternalUrl);
    if (rssList.length > 0) {
      const res = await fetchWithTimeout(rssList[0], {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/rss+xml,application/atom+xml,text/xml' },
      });
      if (!res.ok) {
        return {
          ok: false,
          message: `微信 RSS 订阅源请求失败（HTTP ${res.status}）：${rssList[0]}`,
        };
      }
      const xml = await res.text();
      const links = extractRssLinks(xml);
      return {
        ok: links.length > 0,
        message:
          links.length > 0
            ? `微信 RSS 源可用：从第 1 个订阅源解析到 ${links.length} 篇文章链接。`
            : '已连上 RSS 地址，但未解析出文章链接，请确认地址为标准 RSS/Atom XML。',
      };
    }
    const res = await fetchWithTimeout('https://mp.weixin.qq.com/', {
      headers: {
        'User-Agent': BROWSER_UA,
        ...(cfg.wechat.cookie ? { Cookie: cfg.wechat.cookie } : {}),
      },
    }).catch(() => null);
    if (!res || !res.ok) {
      return { ok: false, message: '无法访问 mp.weixin.qq.com，请检查本机网络或代理。' };
    }
    return {
      ok: true,
      message: cfg.wechat.cookie
        ? '微信站点可达，且已携带本机 Cookie（可配合批量链接或配置 RSS 订阅源自动同步）。'
        : '公众号链接直抓与图片防盗链代理就绪；配置 WeWe-RSS / RSSHub 订阅源后可一键拉取最新公众号文章。',
    };
  }

  throw new Error('不支持的平台测试目标');
}

function xApiTweetToDoc(tweet, includes = {}, collectionIdOverride) {
  const users = new Map((includes.users || []).map((u) => [u.id, u]));
  const mediaMap = new Map((includes.media || []).map((m) => [m.media_key, m]));
  const authorObj = users.get(tweet.author_id);
  const username = authorObj?.username || 'x_user';
  const authorName = authorObj?.name || `@${username}`;
  const docId = `live-x_thread-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const url = `https://x.com/${username}/status/${tweet.id}`;

  const paragraphs = String(tweet.text || '')
    .split(/\n{2,}/)
    .map(cleanTweetText)
    .filter(Boolean);
  const blocks = paragraphs.map((p, i) => ({
    id: `${docId}-t-${i}`,
    type: 'thread_step',
    index: i + 1,
    total: paragraphs.length,
    timestamp: tweet.created_at ? String(tweet.created_at).slice(0, 16) : 'X 书签',
    text: p,
  }));

  const mediaKeys = tweet.attachments?.media_keys || [];
  let coverImageUrl;
  mediaKeys.forEach((key, i) => {
    const m = mediaMap.get(key);
    const imgUrl = m?.url || m?.preview_image_url;
    if (imgUrl) {
      if (!coverImageUrl) coverImageUrl = imgUrl;
      blocks.push({
        id: `${docId}-ximg-${i}`,
        type: 'figure',
        imageUrl: imgUrl,
        caption: `X 书签配图 ${i + 1}`,
      });
    }
  });

  const firstLine = (paragraphs[0] || tweet.text || '').slice(0, 56);
  const title = firstLine.length >= 56 ? `${firstLine}…` : firstLine || `@${username} 的 X 书签`;
  return upsertDoc(
    buildDocument({
      extracted: {
        title,
        subtitle: `来自 X API v2 官方书签同步（@${username}）。`,
        author: authorName,
        authorHandle: `@${username}`,
        coverImageUrl,
        blocks,
        hasBilingual: false,
        mediaType: 'thread',
      },
      source: 'x_thread',
      url,
      docId,
      collectionId: collectionIdOverride,
      tag: 'X 书签同步',
    })
  );
}

async function syncPlatformSource({ platform, limit = 10, collectionId }, baseOrigin) {
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 10));
  const cfg = loadSourcesConfig();
  const existing = loadSavedDocs();
  const existingUrls = new Set(existing.map((d) => d.originalUrl));

  if (platform === 'xiaohongshu') {
    const cookie = cfg.xiaohongshu.cookie;
    if (!cookie) {
      throw new Error('请先在「来源 → 小红书」绑定本机 Cookie，或在已登录浏览器使用 Folio 插件批量同步。');
    }
    let userId = cfg.xiaohongshu.userId;
    if (!userId) {
      const me = await fetchXhsUserMe(cookie);
      userId = me.userId;
      cfg.xiaohongshu.userId = userId;
      cfg.xiaohongshu.accountHint = `已登录：${me.nickname}`;
      saveSourcesConfig(cfg);
    }

    const collectUrls = [];
    const seen = new Set();
    const pushNoteUrl = (noteId, xsecToken) => {
      if (!noteId) return;
      const u = `https://www.xiaohongshu.com/explore/${noteId}${
        xsecToken ? `?xsec_token=${encodeURIComponent(xsecToken)}&xsec_source=pc_collect` : ''
      }`;
      if (!seen.has(u)) {
        seen.add(u);
        collectUrls.push(u);
      }
    };

    try {
      const apiRes = await fetchWithTimeout(
        `https://edith.xiaohongshu.com/api/sns/web/v2/note/collect/page?num=${safeLimit}&cursor=&user_id=${encodeURIComponent(userId)}`,
        {
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'application/json',
            Referer: 'https://www.xiaohongshu.com/',
            Origin: 'https://www.xiaohongshu.com',
            Cookie: cookie,
          },
        }
      );
      if (apiRes.ok) {
        const json = await apiRes.json().catch(() => null);
        const notes = json?.data?.notes || [];
        notes.forEach((n) => pushNoteUrl(n.note_id || n.id, n.xsec_token));
      }
    } catch {
      // 落到主页 HTML 状态解析
    }

    if (collectUrls.length === 0) {
      try {
        const pageRes = await fetchWithTimeout(
          `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(userId)}`,
          {
            headers: {
              'User-Agent': BROWSER_UA,
              Accept: 'text/html',
              Referer: 'https://www.xiaohongshu.com/',
              Cookie: cookie,
            },
          }
        );
        const html = await pageRes.text();
        const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
        if (stateMatch?.[1]) {
          const state = JSON.parse(stateMatch[1].trim().replace(/;\s*$/, '').replace(/:\s*undefined/g, ':null'));
          const buckets = [
            ...(Array.isArray(state?.user?.collectNotes) ? state.user.collectNotes : []),
            ...(Array.isArray(state?.user?.notes) ? state.user.notes.flat() : []),
          ];
          buckets.forEach((item) => {
            const card = item?.noteCard || item;
            pushNoteUrl(card?.noteId || card?.id || item?.id, card?.xsecToken || item?.xsecToken);
          });
        }
      } catch {
        // 交由下方明确指引
      }
    }

    if (collectUrls.length === 0) {
      throw new Error(
        '小红书收藏列表接口触发客户端签名风控（无浏览器 x-s 签名）；请在已登录浏览器打开小红书收藏夹，点击 Folio 浏览器插件一键批量同步。'
      );
    }

    const freshUrls = collectUrls.filter((u) => !existingUrls.has(u)).slice(0, safeLimit);
    const outcomes = await mapWithConcurrency(freshUrls, 2, async (u) => {
      try {
        return { ok: true, doc: await ingestSingleUrl(u, collectionId, baseOrigin) };
      } catch (err) {
        return { ok: false, url: u, message: err instanceof Error ? err.message : String(err) };
      }
    });
    const documents = outcomes.filter((o) => o.ok).map((o) => o.doc);
    const errors = outcomes.filter((o) => !o.ok).map((o) => ({ url: o.url, message: o.message }));
    return {
      ok: true,
      platform,
      fetched: collectUrls.length,
      added: documents.length,
      skipped: collectUrls.length - freshUrls.length,
      documents,
      errors,
      message: `小红书发现 ${collectUrls.length} 条收藏，本次新入库 ${documents.length} 篇。`,
    };
  }

  if (platform === 'x_thread') {
    const bearer = cfg.x_thread.bearerToken;
    if (!bearer) {
      throw new Error(
        '未配置 X API v2 Bearer Token：请在此填写 Bearer Token（需 bookmark.read 权限），或在已登录 X Bookmarks 页用 Folio 浏览器插件一键批量同步。'
      );
    }
    let userId = cfg.x_thread.userId;
    if (!userId) {
      const me = await fetchXUserMe(bearer);
      userId = me.userId;
      cfg.x_thread.userId = userId;
      cfg.x_thread.accountHint = `X API v2 已连接：@${me.username}`;
      saveSourcesConfig(cfg);
    }
    const maxResults = Math.max(5, Math.min(20, safeLimit));
    const url =
      `https://api.x.com/2/users/${encodeURIComponent(userId)}/bookmarks?max_results=${maxResults}` +
      `&expansions=author_id,attachments.media_keys&tweet.fields=created_at,conversation_id` +
      `&user.fields=name,username&media.fields=url,preview_image_url`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': 'FolioReader/1.0', Authorization: `Bearer ${bearer}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.detail || data?.title || `X 书签同步失败（HTTP ${res.status}）`);
    }
    const tweets = Array.isArray(data?.data) ? data.data : [];
    const usersMap = new Map((data?.includes?.users || []).map((u) => [u.id, u]));
    const documents = [];
    let skipped = 0;
    for (const tw of tweets) {
      const uname = usersMap.get(tw.author_id)?.username || 'x_user';
      const tweetUrl = `https://x.com/${uname}/status/${tw.id}`;
      if (existingUrls.has(tweetUrl)) {
        skipped += 1;
        continue;
      }
      documents.push(xApiTweetToDoc(tw, data.includes, collectionId));
    }
    return {
      ok: true,
      platform,
      fetched: tweets.length,
      added: documents.length,
      skipped,
      documents,
      errors: [],
      message: `X 书签拉取 ${tweets.length} 条，新入库 ${documents.length} 篇，跳过已存在 ${skipped} 篇。`,
    };
  }

  if (platform === 'wechat') {
    const rssList = parseRssUrls(cfg.wechat.rssUrls).filter(isAllowedExternalUrl);
    if (rssList.length === 0) {
      throw new Error(
        '尚未配置微信公众号 RSS 订阅源；请在上方填入 WeWe-RSS / RSSHub 订阅地址，或直接用「网页链接批量导入」粘贴公众号文章链接。'
      );
    }
    const discovered = [];
    const seen = new Set();
    const feedErrors = [];
    for (const feedUrl of rssList) {
      try {
        const res = await fetchWithTimeout(feedUrl, {
          headers: { 'User-Agent': BROWSER_UA, Accept: 'application/rss+xml,application/atom+xml,text/xml' },
        });
        if (!res.ok) {
          feedErrors.push({ url: feedUrl, message: `RSS 返回 HTTP ${res.status}` });
          continue;
        }
        const xml = await res.text();
        extractRssLinks(xml).forEach((link) => {
          if (!seen.has(link) && isAllowedExternalUrl(link)) {
            seen.add(link);
            discovered.push(link);
          }
        });
      } catch (err) {
        feedErrors.push({ url: feedUrl, message: err instanceof Error ? err.message : String(err) });
      }
    }
    if (discovered.length === 0) {
      throw new Error(feedErrors[0]?.message || '微信 RSS 订阅源未解析出可抓取的文章链接');
    }
    const freshUrls = discovered.filter((u) => !existingUrls.has(u)).slice(0, safeLimit);
    const outcomes = await mapWithConcurrency(freshUrls, 2, async (u) => {
      try {
        return { ok: true, doc: await ingestSingleUrl(u, collectionId, baseOrigin) };
      } catch (err) {
        return { ok: false, url: u, message: err instanceof Error ? err.message : String(err) };
      }
    });
    const documents = outcomes.filter((o) => o.ok).map((o) => o.doc);
    const errors = [
      ...feedErrors,
      ...outcomes.filter((o) => !o.ok).map((o) => ({ url: o.url, message: o.message })),
    ];
    return {
      ok: true,
      platform,
      fetched: discovered.length,
      added: documents.length,
      skipped: discovered.length - freshUrls.length,
      documents,
      errors,
      message: `从 ${rssList.length} 个公众号 RSS 发现 ${discovered.length} 篇，新入库 ${documents.length} 篇。`,
    };
  }

  throw new Error('不支持的同步平台');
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

function isPrivateHost(hostname = '') {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '::1' ||
    /^127\./.test(h) ||
    /^0\./.test(h) ||
    /^10\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h)
  );
}

const IMAGE_EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/avif': 'avif',
};

function imageCacheHash(target) {
  return crypto.createHash('sha256').update(String(target)).digest('hex').slice(0, 32);
}

function imageCacheStats() {
  try {
    const files = fs.readdirSync(IMAGE_CACHE_DIR);
    let bytes = 0;
    for (const name of files) {
      try {
        bytes += fs.statSync(path.join(IMAGE_CACHE_DIR, name)).size;
      } catch {
        // 忽略读取失败的单个文件
      }
    }
    return { count: files.length, bytes, limitBytes: IMAGE_CACHE_LIMIT_BYTES };
  } catch {
    return { count: 0, bytes: 0, limitBytes: IMAGE_CACHE_LIMIT_BYTES };
  }
}

// 命中优先：不知道上游 content-type 时按 URL hash 前缀找已落盘图片。
function readImageCache(target) {
  const hash = imageCacheHash(target);
  try {
    const hit = fs.readdirSync(IMAGE_CACHE_DIR).find((name) => name.startsWith(`${hash}.`));
    if (!hit) return null;
    const ext = hit.slice(hash.length + 1);
    const mime =
      Object.entries(IMAGE_EXT_BY_MIME).find(([, value]) => value === ext)?.[0] ||
      'application/octet-stream';
    return { buf: fs.readFileSync(path.join(IMAGE_CACHE_DIR, hit)), mime };
  } catch {
    return null;
  }
}

// 幂等写盘、只增不删：超出预算时跳过缓存但仍正常返回图片。
function writeImageCache(target, contentType, buf) {
  const stats = imageCacheStats();
  if (stats.bytes + buf.length > IMAGE_CACHE_LIMIT_BYTES) return false;
  try {
    fs.mkdirSync(IMAGE_CACHE_DIR, { recursive: true });
    const baseType = String(contentType).split(';')[0].trim().toLowerCase();
    const ext = IMAGE_EXT_BY_MIME[baseType] || 'bin';
    const file = path.join(IMAGE_CACHE_DIR, `${imageCacheHash(target)}.${ext}`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
    return true;
  } catch {
    return false;
  }
}

function getAiStatus() {
  return {
    baseUrl: AI_BASE_URL,
    model: AI_MODEL,
    hasKey: Boolean(AI_KEY),
    configured: Boolean(AI_KEY) || AI_BASE_URL.startsWith('http://127.0.0.1'),
    workingModel: aiWorkingModel,
  };
}

// 统一的 OpenAI 兼容 chat/completions 调用，兼容返回 content 为字符串或数组的上游。
async function callAiChat(messages, maxTokens = 700, model = AI_MODEL, timeoutMs = AI_TIMEOUT_MS) {
  const headers = { 'Content-Type': 'application/json' };
  if (AI_KEY) headers.Authorization = `Bearer ${AI_KEY}`;
  let res;
  try {
    res = await fetchWithTimeout(
      `${AI_BASE_URL}/chat/completions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, stream: false }),
      },
      timeoutMs
    );
  } catch (err) {
    throw new Error(`连不上 AI 接口 ${AI_BASE_URL}：${err instanceof Error ? err.message : String(err)}`);
  }
  const raw = await res.text();
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`AI 接口返回非 JSON（HTTP ${res.status}）：${raw.slice(0, 120)}`);
  }
  if (!res.ok) {
    const detail = json?.error?.message || json?.message || raw.slice(0, 120);
    throw new Error(`AI 接口 HTTP ${res.status}：${detail}（可在引擎环境变量 FOLIO_AI_MODEL / FOLIO_AI_KEY 调整模型与鉴权）`);
  }
  const first = json?.choices?.[0]?.message?.content;
  const answer =
    (typeof first === 'string' ? first : '') ||
    (Array.isArray(first) ? first.find((c) => c?.text)?.text : '') ||
    (Array.isArray(json?.content) ? json.content.find((c) => c?.text)?.text : '') ||
    '';
  if (!String(answer).trim()) throw new Error('AI 接口未返回文本内容');
  return { answer: String(answer).trim(), model: json?.model || model };
}

// 本机网关的模型可用性会随上游限流变化：先从 /models 拉取真实可用清单，
// 按「配置模型 → 上次成功模型 → 同类快速模型」依次尝试，并缓存成功者。
async function listAiModels() {
  try {
    const headers = AI_KEY ? { Authorization: `Bearer ${AI_KEY}` } : {};
    const res = await fetchWithTimeout(`${AI_BASE_URL}/models`, { headers }, 6000);
    if (!res.ok) return [];
    const json = await res.json();
    const ids = (Array.isArray(json?.data) ? json.data : [])
      .map((m) => String(m?.id || ''))
      .filter(Boolean);
    const fast = ids.filter((id) => /deepseek-v4\.1-flash/i.test(id));
    return [...new Set([...fast, ...ids])].slice(0, 8);
  } catch {
    return [];
  }
}

async function callAiChatWithFallback(messages, maxTokens = 700, perModelTimeoutMs = 10000) {
  // 上次成功的模型优先，避免每次都从慢/限流的候选重新试起。
  const candidates = aiWorkingModel ? [aiWorkingModel] : [AI_MODEL];
  if (aiWorkingModel && aiWorkingModel !== AI_MODEL) candidates.push(AI_MODEL);
  if (AI_FALLBACK_ENABLED) {
    for (const id of await listAiModels()) {
      if (!candidates.includes(id)) candidates.push(id);
    }
  }
  const errors = [];
  for (const model of candidates.slice(0, 4)) {
    try {
      const result = await callAiChat(
        messages,
        maxTokens,
        model,
        Math.min(AI_TIMEOUT_MS, perModelTimeoutMs)
      );
      aiWorkingModel = model;
      saveAiWorkingModel(model);
      return result;
    } catch (err) {
      errors.push(`${model}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(
    `AI 接口候选模型均失败（${errors.slice(0, 2).join('；')}）` +
      '。可在引擎环境变量 FOLIO_AI_BASE_URL / FOLIO_AI_MODEL / FOLIO_AI_KEY 指定自建端点。'
  );
}

const clip = (value, max) => String(value || '').trim().slice(0, max);

function extractJsonObject(raw) {
  let text = String(raw || '').trim();
  // 模型常在 JSON 外裹一层 markdown 代码块或前后解释。
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = text.indexOf('{');
  if (start === -1) return '';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

function repairTruncatedJson(text) {
  const stack = [];
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') stack.pop();
  }
  let out = text.replace(/,\s*$/, '');
  if (escaped) out = out.slice(0, -1);
  if (inString) out += '"';
  return out + stack.reverse().join('');
}

function parseSynthesisJson(raw) {
  let candidate = extractJsonObject(raw)
    .replace(/,\s*([}\]])/g, '$1') // 尾随逗号
    .replace(/[\u0000-\u001f]/g, ' '); // 字符串内的硬换行/控制字符
  if (!candidate) throw new Error('AI 未返回结构化 JSON');
  try {
    return JSON.parse(candidate);
  } catch (err) {
    try {
      return JSON.parse(repairTruncatedJson(candidate));
    } catch {
      throw new Error(
        `AI 返回的 JSON 无法解析：${err instanceof Error ? err.message : String(err)}；片段：${candidate.slice(0, 260)}`
      );
    }
  }
}

function buildSynthesisPayload(body, parsed, model) {
  const docs = Array.isArray(body?.documents) ? body.documents.slice(0, 40) : [];
  const validIds = new Set(docs.map((d) => String(d?.id || '')));
  const asArray = (v) => (Array.isArray(v) ? v : []);
  const prevVersion = String(body?.previousVersion || '');
  const minor = Number((prevVersion.split('.')[1] ?? '-1')) + 1;
  const version = prevVersion ? `v1.${Math.max(0, minor)}` : 'v1.0';

  const pillars = asArray(parsed?.pillars)
    .slice(0, 6)
    .map((p, i) => ({
      id: `p-ai-${Date.now()}-${i}`,
      stageTag: clip(p?.stageTag, 24) || `阶段 ${i + 1}`,
      title: clip(p?.title, 160) || `洞察 ${i + 1}`,
      summary: clip(p?.summary, 400),
      keyPoints: asArray(p?.keyPoints).slice(0, 4).map((k) => clip(k, 240)).filter(Boolean),
      citedDocIds: asArray(p?.citedDocIds)
        .map((id) => String(id))
        .filter((id) => validIds.has(id))
        .slice(0, 3),
    }))
    .filter((p) => p.summary || p.keyPoints.length > 0);

  return {
    synthesis: {
      collectionId: String(body?.collectionId || ''),
      version,
      updatedAt: '刚刚 · AI 增量提炼',
      modelLabel: `${model} · folio-synthesize`,
      synthesizedDocCount: docs.length,
      coreMentalModel: clip(parsed?.coreMentalModel, 600) || '暂无可归纳的核心认知框架。',
      pillars,
      pitfalls: asArray(parsed?.pitfalls).slice(0, 6).map((p) => clip(p, 240)).filter(Boolean),
      openQuestions: asArray(parsed?.openQuestions)
        .slice(0, 4)
        .map((q) => clip(q, 240))
        .filter(Boolean),
    },
    model,
  };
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
        ai: getAiStatus(),
        reader: getReaderStatus(),
        imageCache: imageCacheStats(),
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
            bearerToken: '',
            rssUrls: '',
            userId: '',
            accountHint: '已断开登录态',
            updatedAt: now,
          };
        } else {
          cfg[key] = {
            ...cfg[key],
            connected: true,
            mode: body.mode || cfg[key].mode,
            accountHint: String(body.accountHint ?? cfg[key].accountHint ?? '').trim(),
            ...(typeof body.cookie === 'string' && body.cookie.trim()
              ? { cookie: body.cookie.trim() }
              : {}),
            ...(key === 'x_thread' && typeof body.bearerToken === 'string' && body.bearerToken.trim()
              ? { bearerToken: body.bearerToken.trim() }
              : {}),
            ...(typeof body.userId === 'string' && body.userId.trim()
              ? { userId: body.userId.trim() }
              : {}),
            ...(key === 'wechat' && typeof body.rssUrls === 'string'
              ? { rssUrls: body.rssUrls.trim() }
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

    if (req.method === 'POST' && reqUrl.pathname === '/api/sources/test') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await testPlatformSource(body?.target);
        return sendJson(res, 200, { ...result, sources: getSanitizedSourcesStatus() });
      } catch (err) {
        return sendJson(res, 200, {
          ok: false,
          message: err instanceof Error ? err.message : '连通性检查失败',
          sources: getSanitizedSourcesStatus(),
        });
      }
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/sources/sync') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await syncPlatformSource(
          {
            platform: body?.platform,
            limit: body?.limit,
            collectionId: body?.collectionId,
          },
          baseOrigin
        );
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 422, {
          ok: false,
          error: err instanceof Error ? err.message : '平台同步失败',
        });
      }
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/documents') {
      return sendJson(res, 200, { documents: loadSavedDocs() });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/documents/urls') {
      const docs = loadSavedDocs();
      const urls = [];
      const xhsNoteIds = [];
      const xStatusIds = [];
      for (const d of docs) {
        const u = String(d?.originalUrl || '').trim();
        if (!u) continue;
        urls.push(u);
        const xhsM = u.match(/xiaohongshu\.com\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/i);
        if (xhsM?.[1]) xhsNoteIds.push(xhsM[1]);
        const xM = u.match(/(?:x\.com|twitter\.com)\/[^/]+\/status\/(\d+)/i);
        if (xM?.[1]) xStatusIds.push(xM[1]);
      }
      return sendJson(res, 200, {
        urls: [...new Set(urls)],
        xhsNoteIds: [...new Set(xhsNoteIds)],
        xStatusIds: [...new Set(xStatusIds)],
        count: docs.length,
      });
    }

    if (reqUrl.pathname.startsWith('/api/documents/')) {
      const restPath = reqUrl.pathname.slice('/api/documents/'.length);
      if (req.method === 'POST' && restPath.endsWith('/translate')) {
        const targetId = decodeURIComponent(restPath.slice(0, -'/translate'.length));
        try {
          const docs = loadSavedDocs();
          const doc = docs.find((d) => d.id === targetId);
          if (!doc) return sendJson(res, 404, { error: '文档不存在' });
          const translated = await translateDocumentToBilingual(doc);
          saveDocs(docs.map((d) => (d.id === targetId ? translated : d)));
          return sendJson(res, 200, { ok: true, document: translated });
        } catch (err) {
          return sendJson(res, 502, {
            error: err instanceof Error ? err.message : '双语翻译失败',
          });
        }
      }
      const docId = decodeURIComponent(restPath);
      if (!docId || docId.includes('/')) {
        return sendJson(res, 400, { error: '无效的文档 ID' });
      }
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req, 128 * 1024);
        const updated = updateSavedDoc(docId, body);
        if (!updated) return sendJson(res, 404, { error: '文档不存在或尚未持久化' });
        return sendJson(res, 200, { ok: true, document: updated });
      }
      if (req.method === 'DELETE') {
        const outcome = deleteSavedDoc(docId);
        if (!outcome.deleted) return sendJson(res, 404, { error: '文档不存在或尚未持久化' });
        return sendJson(res, 200, { ok: true, id: docId, count: outcome.count });
      }
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/state') {
      const state = loadAppState();
      return sendJson(res, 200, state || { initialized: false, notes: [], progress: {} });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/state') {
      const body = await readJsonBody(req, 1024 * 1024);
      const state = saveAppState(body);
      return sendJson(res, 200, { ok: true, updatedAt: state.updatedAt });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/logs') {
      return sendJson(res, 200, { logs: loadIngestLogs() });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/logs') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const log = appendIngestLog(body);
        return sendJson(res, 200, { ok: true, log });
      } catch (err) {
        return sendJson(res, 422, {
          error: err instanceof Error ? err.message : '日志写入失败',
        });
      }
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/synthesis-history') {
      const id = String(reqUrl.searchParams.get('collectionId') || '');
      const versions = loadSynthesisHistory()[id];
      return sendJson(res, 200, {
        versions: Array.isArray(versions) ? versions : [],
        initialized: Array.isArray(versions) && versions.length > 0,
      });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/export') {
      try {
        const body = await readJsonBody(req, 1024 * 1024);
        return sendJson(res, 200, { ok: true, ...exportCollection(body) });
      } catch (err) {
        return sendJson(res, 422, {
          error: err instanceof Error ? err.message : '导出失败',
        });
      }
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/export-file') {
      const name = String(reqUrl.searchParams.get('name') || '');
      if (!/^folio-[\w-]+\.html$/.test(name)) {
        return sendJson(res, 400, { error: '无效的导出文件名' });
      }
      const target = path.resolve(EXPORTS_DIR, name);
      if (!target.startsWith(EXPORTS_DIR + path.sep) || !fs.existsSync(target)) {
        return sendJson(res, 404, { error: '导出文件不存在' });
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(target).pipe(res);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/image-proxy') {
      const target = reqUrl.searchParams.get('url');
      if (!target || !/^https?:\/\//i.test(target)) {
        return sendJson(res, 400, { error: '无效图片地址' });
      }
      const u = new URL(target);
      if (isPrivateHost(u.hostname)) {
        return sendJson(res, 400, { error: '不允许代理本机或内网地址' });
      }
      const cached = readImageCache(target);
      if (cached) {
        res.writeHead(200, {
          'Content-Type': cached.mime,
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
          'X-Folio-Cache': 'HIT',
        });
        res.end(cached.buf);
        return;
      }
      let referer = `${u.protocol}//${u.host}/`;
      if (u.host.includes('qpic.cn') || u.host.includes('weixin')) {
        referer = 'https://mp.weixin.qq.com/';
      } else if (u.host.includes('xhscdn.com') || u.host.includes('xiaohongshu')) {
        referer = 'https://www.xiaohongshu.com/';
      }
      const upstream = await fetchWithTimeout(
        target,
        { headers: { 'User-Agent': BROWSER_UA, Referer: referer }, redirect: 'follow' },
        IMAGE_FETCH_TIMEOUT_MS
      );
      if (upstream.url && isPrivateHost(new URL(upstream.url).hostname)) {
        return sendJson(res, 400, { error: '不允许代理本机或内网地址' });
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!upstream.ok || !contentType.startsWith('image/')) {
        res.writeHead(404);
        res.end();
        return;
      }
      const declaredSize = Number(upstream.headers.get('content-length') || 0);
      if (declaredSize > 12 * 1024 * 1024) {
        return sendJson(res, 413, { error: '图片过大（上限 12MB）' });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 12 * 1024 * 1024) {
        return sendJson(res, 413, { error: '图片过大（上限 12MB）' });
      }
      const cacheOk = writeImageCache(target, contentType, buf);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
        'X-Folio-Cache': cacheOk ? 'MISS' : 'BYPASS',
      });
      res.end(buf);
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/image-cache/status') {
      return sendJson(res, 200, imageCacheStats());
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
      if (urls.length > 20) {
        return sendJson(res, 400, { error: '单次最多导入 20 条链接，请分批进行' });
      }
      // 并发池：避免 20 条链接串行等待（单条最坏 18s）拖到数分钟，同时限制对上游的压力。
      const startedAt = Date.now();
      const uniqueUrls = [...new Set(urls.map((item) => String(item).trim()))];
      const outcomes = await mapWithConcurrency(uniqueUrls, 3, async (u) => {
        try {
          return { ok: true, doc: await ingestSingleUrl(u, body.collectionId, baseOrigin) };
        } catch (err) {
          return { ok: false, url: u, message: err instanceof Error ? err.message : String(err) };
        }
      });
      const created = outcomes.filter((o) => o.ok).map((o) => o.doc);
      const errors = outcomes
        .filter((o) => !o.ok)
        .map((o) => ({ url: o.url, message: o.message }));
      if (created.length === 0) {
        return sendJson(res, 422, {
          error: errors[0]?.message || '抓取失败',
          errors,
        });
      }
      return sendJson(res, 200, {
        documents: created,
        errors,
        elapsedMs: Date.now() - startedAt,
      });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest-text') {
      const body = await readJsonBody(req);
      const doc = ingestFromRawText(body);
      return sendJson(res, 200, { document: doc });
    }

async function translateDocumentToBilingual(doc) {
  const candidates = [];
  for (let i = 0; i < (doc.blocks || []).length; i++) {
    const b = doc.blocks[i];
    if (!b || (b.type !== 'paragraph' && b.type !== 'thread_step' && b.type !== 'quote')) continue;
    const text = String(b.text || '').trim();
    const ascii = (text.match(/[A-Za-z]/g) || []).length;
    const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    if (ascii >= 28 && ascii > cjk * 1.4) {
      candidates.push({ idx: i, block: b, text });
    }
  }
  if (candidates.length === 0) {
    return doc;
  }

  const nextBlocks = [...(doc.blocks || [])];
  for (let start = 0; start < candidates.length; start += 2) {
    const batch = candidates.slice(start, start + 2);
    const promptList = batch.map((c, j) => `[${j}] ${c.text.slice(0, 1200)}`).join('\n\n');
    const messages = [
      {
        role: 'system',
        content:
          '你是资深 AI 技术文章翻译专家。把下面编号的英文段落逐条翻译为准确、自然、地道的技术简体中文，保留英文专有名词（如 GRPO、OPD、Flow Matching、Attention、Tokenizer）。' +
          '只输出严格 JSON 数组，长度与输入一致，格式：["中文译文0","中文译文1",...]。不要 markdown 代码块，不要解释。',
      },
      { role: 'user', content: promptList },
    ];
    const res = await callAiChatWithFallback(messages, 1800, 45000);
    let raw = String(res.answer || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const arrStart = raw.indexOf('[');
    const arrEnd = raw.lastIndexOf(']');
    if (arrStart === -1 || arrEnd <= arrStart) {
      throw new Error('AI 翻译结果非合法 JSON 数组');
    }
    const translations = JSON.parse(raw.slice(arrStart, arrEnd + 1));
    batch.forEach((c, j) => {
      const zh = String(translations[j] || '').trim();
      if (!zh) return;
      nextBlocks[c.idx] = {
        id: c.block.id,
        type: 'bilingual',
        en: c.text,
        zh,
      };
    });
  }

  const firstZh = nextBlocks.find((b) => b.type === 'bilingual' && b.zh)?.zh || '';
  return {
    ...doc,
    hasBilingual: true,
    subtitle: firstZh ? firstZh.slice(0, 120) : doc.subtitle,
    blocks: nextBlocks,
  };
}

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest-clip') {
      try {
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const doc = await ingestClip(body, baseOrigin);
        return sendJson(res, 200, { document: doc });
      } catch (err) {
        return sendJson(res, 422, {
          error: err instanceof Error ? err.message : '浏览器收录失败',
        });
      }
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/ingest-clips') {
      try {
        const body = await readJsonBody(req, 14 * 1024 * 1024);
        const clips = Array.isArray(body?.clips) ? body.clips.slice(0, 50) : [];
        if (clips.length === 0) {
          return sendJson(res, 400, { error: '请提供至少一条可收录内容' });
        }
        const documents = [];
        const errors = [];
        for (const item of clips) {
          try {
            const payload = body.collectionId && !item.collectionId
              ? { ...item, collectionId: body.collectionId }
              : item;
            documents.push(await ingestClip(payload, baseOrigin));
          } catch (err) {
            errors.push({
              url: String(item?.url || ''),
              message: err instanceof Error ? err.message : '收录失败',
            });
          }
        }
        if (documents.length === 0) {
          return sendJson(res, 422, {
            error: errors[0]?.message || '批量收录失败',
            errors,
          });
        }
        return sendJson(res, 200, { documents, errors });
      } catch (err) {
        return sendJson(res, 422, {
          error: err instanceof Error ? err.message : '批量浏览器收录失败',
        });
      }
    }

    // 真实伴读问答：把选中段落、文档标题与最近对话一起交给可配置 AI 接口。
    if (req.method === 'POST' && reqUrl.pathname === '/api/ask') {
      try {
        const body = await readJsonBody(req, 256 * 1024);
        const question = String(body?.question || '').trim().slice(0, 600);
        if (!question) return sendJson(res, 400, { error: '请输入问题' });
        const excerpt = String(body?.excerpt || '').trim().slice(0, 1200);
        const docTitle = String(body?.docTitle || '').trim().slice(0, 160);
        const history = Array.isArray(body?.history)
          ? body.history.slice(-6).map((h) => ({
              role: h?.role === 'assistant' ? 'assistant' : 'user',
              content: String(h?.text || '').slice(0, 800),
            }))
          : [];
        const messages = [
          {
            role: 'system',
            content:
              '你是 Folio 作岩居的中文伴读助手。只依据用户选中的段落摘录与文档标题作答，用简体中文，务实、具体、少套话，' +
              '优先给可操作的判断与检查法，不编造原文没有的数据。回答控制在 200–300 字，不要写开场白、小标题套话或客套结尾。',
          },
          {
            role: 'system',
            content: `当前阅读：《${docTitle || '未命名文档'}》\n选中段落摘录：「${excerpt || '（无摘录）'}」`,
          },
          ...history,
          { role: 'user', content: question },
        ];
        const result = await callAiChatWithFallback(messages);
        return sendJson(res, 200, { ...result, via: 'openai-compatible' });
      } catch (err) {
        return sendJson(res, 502, {
          error: err instanceof Error ? err.message : '伴读接口调用失败',
        });
      }
    }

    // 板块知识体系增量提炼：让 AI 读取当前板块真实收录 + 个人批注，产出结构化 Synthesis。
    if (req.method === 'POST' && reqUrl.pathname === '/api/synthesize') {
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const docs = Array.isArray(body?.documents) ? body.documents.slice(0, 40) : [];
        if (docs.length === 0) {
          return sendJson(res, 400, { error: '该板块暂无可提炼的收录全文' });
        }
        const notes = Array.isArray(body?.notes) ? body.notes.slice(0, 20) : [];
        const docList = docs
          .map(
            (d, i) =>
              `${i + 1}. [${clip(d?.id, 80)}] ${clip(d?.title, 120)}｜${clip(
                d?.subtitle || (Array.isArray(d?.tldr) ? d.tldr[0] : ''),
                200
              )}`
          )
          .join('\n');
        const noteList = notes
          .map((n, i) => `${i + 1}. ${clip(n?.excerpt, 160)}${n?.note ? `（批注：${clip(n.note, 160)}）` : ''}`)
          .join('\n');
        const messages = [
          {
            role: 'system',
            content:
              '你是 Folio 作岩居的知识体系提炼器。按「问题 → 改法 → 收益 → 新瓶颈」梳理技术演进脉络，' +
              '用简体中文，务实、具体、少 AI 套话，不编造未提供的论文结论或数字。' +
              '只输出一个严格 JSON 对象（不要 markdown 代码块、不要解释），格式为：' +
              '{"coreMentalModel":"...","pillars":[{"stageTag":"...","title":"...","summary":"...","keyPoints":["..."],"citedDocIds":["..."]}],' +
              '"pitfalls":["..."],"openQuestions":["..."]}。' +
              '输出必须紧凑、单行、无注释、无尾随逗号、字符串内不要换行；每条文字不超过 60 字。' +
              'pillars 给 2–3 条，每条 keyPoints 给 2 条，citedDocIds 只能从下方收录清单的方括号 id 中选取（最多 3 个）。',
          },
          {
            role: 'user',
            content:
              `板块：${clip(body?.collectionName, 80)}（${clip(body?.collectionDescription, 200)}）\n` +
              `上一版：${clip(body?.previousVersion, 20) || '无'}，本次为增量提炼，重点写新增认知而不是重复旧结论。\n\n` +
              `收录清单（${docs.length} 篇）：\n${docList}\n\n` +
              `我的高亮与批注（${notes.length} 条）：\n${noteList || '（暂无）'}`,
          },
        ];
        let result = await callAiChatWithFallback(messages, 2400, 35000);
        let parsed;
        try {
          parsed = parseSynthesisJson(result.answer);
        } catch (parseErr) {
          // 只在「模型输出不是合法 JSON」时重试一次，网络/模型故障不重复消耗候选。
          if (!(parseErr instanceof Error) || !/JSON/.test(parseErr.message)) throw parseErr;
          result = await callAiChatWithFallback(
            [
              ...messages,
              {
                role: 'system',
                content:
                  '上次输出不是合法 JSON。请只输出一个紧凑单行的 JSON 对象，不要代码块、注释、换行或额外文字，' +
                  '字段固定为 coreMentalModel / pillars / pitfalls / openQuestions，所有文字短句不超过 60 字。',
              },
            ],
            2400,
            35000
          );
          parsed = parseSynthesisJson(result.answer);
        }
        const payload = buildSynthesisPayload(body, parsed, result.model);
        const versions = appendSynthesisHistory(payload.synthesis);
        return sendJson(res, 200, { ...payload, versions, via: 'openai-compatible' });
      } catch (err) {
        return sendJson(res, 502, {
          error: err instanceof Error ? err.message : '知识体系提炼失败',
        });
      }
    }

async function resolveImageDataUrl(rawUrl) {
  let target = String(rawUrl || '').trim();
  if (!target) return null;
  if (target.includes('/api/image-proxy?url=')) {
    try {
      const parsed = new URL(target, `http://127.0.0.1:${PORT}`);
      target = parsed.searchParams.get('url') || target;
    } catch {
      // 忽略
    }
  }
  if (!/^https?:\/\//i.test(target)) return null;
  const cached = readImageCache(target);
  if (cached && cached.buf.length <= 4 * 1024 * 1024) {
    return `data:${cached.mime};base64,${cached.buf.toString('base64')}`;
  }
  const u = new URL(target);
  if (isPrivateHost(u.hostname)) return null;
  const referer =
    u.host.includes('qpic.cn') || u.host.includes('weixin')
      ? 'https://mp.weixin.qq.com/'
      : u.host.includes('xhscdn.com') || u.host.includes('xiaohongshu')
      ? 'https://www.xiaohongshu.com/'
      : `${u.protocol}//${u.host}/`;
  const res = await fetchWithTimeout(target, { headers: { 'User-Agent': BROWSER_UA, Referer: referer } }, 12000);
  if (!res.ok) return null;
  const mime = res.headers.get('content-type') || 'image/jpeg';
  if (!mime.startsWith('image/')) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 4 * 1024 * 1024) return null;
  writeImageCache(target, mime, buf);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function listVisionModels() {
  const models = await listAiModels();
  const vision = models.filter((id) => /gemini|gpt-4o|gpt-5|claude|vision|vl|omni/i.test(id));
  return [...new Set([...vision, ...models])].slice(0, 5);
}

    if (req.method === 'POST' && reqUrl.pathname === '/api/ocr-images') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const docId = String(body?.docId || '').trim();
        const docs = loadSavedDocs();
        const doc = docs.find((d) => d.id === docId);
        if (!doc) return sendJson(res, 404, { error: '文档不存在，请先刷新同步后再识图' });

        const imgUrls = [];
        for (const b of doc.blocks || []) {
          if (b.type === 'hero_gallery' && Array.isArray(b.slides)) {
            b.slides.forEach((s) => s?.imageUrl && imgUrls.push(s.imageUrl));
          } else if (b.type === 'figure' && b.imageUrl) {
            imgUrls.push(b.imageUrl);
          }
        }
        const uniqueImgs = [...new Set(imgUrls)].slice(0, 5);
        if (uniqueImgs.length === 0) {
          return sendJson(res, 400, { error: '该文章没有可识别的图片' });
        }

        const dataUrls = (await Promise.all(uniqueImgs.map(resolveImageDataUrl))).filter(Boolean);
        if (dataUrls.length === 0) {
          return sendJson(res, 422, { error: '图片读取失败或单张超过 4MB，暂时无法识别' });
        }

        const userContent = [
          {
            type: 'text',
            text:
              `这是一篇标题为《${doc.title}》的图文收藏。请把这 ${dataUrls.length} 张图片里的核心文字内容、` +
              '公式、步骤或对比要点按图序提取整理为清晰的简体中文段落（不要编造图片里没有的文字，每张图用「图 N：…」开头）。',
          },
          ...dataUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
        ];
        const messages = [
          { role: 'system', content: '你是精准的图文内容转录助手，负责把技术笔记图片中的文字与要点结构化还原。' },
          { role: 'user', content: userContent },
        ];

        const candidates = await listVisionModels();
        if (candidates.length === 0 && AI_MODEL) candidates.push(AI_MODEL);
        let result = null;
        let lastErr = null;
        for (const m of candidates) {
          try {
            result = await callAiChat(messages, 1600, m, 35000);
            if (result?.answer) break;
          } catch (e) {
            lastErr = e;
          }
        }
        if (!result?.answer) {
          throw lastErr || new Error('当前 AI 模型不支持多模态识图或上游限流');
        }

        const ocrLines = result.answer
          .split(/\n{2,}/)
          .map((s) => s.trim())
          .filter(Boolean);
        const ocrPrefix = `${doc.id}-ocr-`;
        const baseBlocks = (doc.blocks || []).filter((b) => !String(b.id || '').startsWith(ocrPrefix));
        const newBlocks = [
          ...baseBlocks,
          { id: `${ocrPrefix}h`, type: 'heading', level: 2, text: '图片文字提取（AI 转录）' },
          ...ocrLines.map((line, i) => ({
            id: `${ocrPrefix}p-${i}`,
            type: 'paragraph',
            text: line,
          })),
        ];
        const updatedDoc = { ...doc, blocks: newBlocks };
        const nextDocs = docs.map((d) => (d.id === doc.id ? updatedDoc : d));
        saveDocs(nextDocs);
        return sendJson(res, 200, { ok: true, document: updatedDoc, model: result.model });
      } catch (err) {
        return sendJson(res, 502, {
          error: err instanceof Error ? err.message : '图片文字识别失败',
        });
      }
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/publish-r2') {
      try {
        const scriptPath = path.join(ROOT, 'scripts', 'publish-r2.mjs');
        const stdout = await new Promise((resolve, reject) => {
          execFile('node', [scriptPath], { cwd: ROOT, timeout: 90000 }, (err, out, errOut) => {
            if (err) return reject(new Error(errOut || err.message));
            resolve(out);
          });
        });
        const lines = String(stdout).trim().split(/\r?\n/);
        const parsed = JSON.parse(lines[lines.length - 1]);
        return sendJson(res, 200, parsed);
      } catch (err) {
        return sendJson(res, 502, {
          error: err instanceof Error ? err.message : '推送到 Cloudflare R2 失败',
        });
      }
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
