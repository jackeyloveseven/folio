#!/usr/bin/env node
/**
 * 小红书「零 AI 额度」标准补抓脚本（CDP 直连你自己登录的 Edge）
 *
 * 原理：用 --remote-debugging-port 启动一个【独立 profile】的 Edge（你扫码登录一次即可，
 * 之后复用），逐篇 page.goto，从页面 window.__INITIAL_STATE__.note.noteDetailMap 读取
 * 结构化数据（正文 / 全部图片 / 视频时长+流地址 / 作者 / 标签），不看截图、不调用任何模型。
 * 输出与 apply-xhs-batch.mjs 同构，抓完自动入库。
 *
 * 用法：
 *   node scripts/xhs-crawl.mjs --dry-run                 # 只看待抓队列
 *   node scripts/xhs-crawl.mjs --limit 18                # 抓 18 篇并入库
 *   node scripts/xhs-crawl.mjs --collection col-reflections --limit 18
 *   node scripts/xhs-crawl.mjs --limit 18 --download-video   # 视频笔记同时缓存 mp4（供本地转写）
 *
 * 风控红线：4.2–6.0s 随机间隔；出现验证码 / 461 / 登录失效立即停止并保存已抓部分，绝不绕过。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_FILE = path.join(ROOT, 'server', 'data', 'documents.json');
const BATCH_DIR = path.join(ROOT, 'server', 'data', 'crawl-batches');
const VIDEO_DIR = path.join(ROOT, 'server', 'data', 'video-cache');

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const PORT = Number(opt('port', 9222));
const LIMIT = Number(opt('limit', 18));
const COLLECTION = opt('collection', '');
const PROFILE = path.resolve(opt('profile', path.join(ROOT, 'server', 'data', 'edge-profile')));
const EDGE = opt('edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
const MAX_VIDEO_MB = Number(opt('max-video-mb', 300));
const VIDEOS_ONLY = flag('videos-only');
const IDS_FILTER = new Set(String(opt('ids', '')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const SKIP_IDS = new Set(String(opt('skip', '6add9870000000002a0323cf,6ac6db380000000018029381')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = () => 4200 + Math.floor(Math.random() * 1800);
const noteIdOf = (u = '') => (String(u).match(/\/explore\/([0-9a-f]{24})/i) || [])[1]?.toLowerCase() || '';

// ---------- 队列：默认抓仍是「仅卡片摘要」且非视频的小红书文档；--videos-only 抓待转写视频；--ids 定向抓取 ----------
function buildQueue() {
  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const items = docs
    .filter((d) => d.source === 'xiaohongshu')
    .filter((d) => !COLLECTION || d.collectionId === COLLECTION)
    .filter((d) => {
      const id = noteIdOf(d.originalUrl);
      if (!id) return false;
      if (IDS_FILTER.size > 0) return IDS_FILTER.has(id);
      if (VIDEOS_ONLY) return d.mediaType === 'video' && d.videoMeta?.transcriptStatus !== 'ready';
      return (d.tags || []).includes('仅卡片摘要') && d.mediaType !== 'video';
    })
    .map((d) => ({
      noteId: noteIdOf(d.originalUrl),
      url: d.originalUrl,
      title: d.title,
      collectionId: d.collectionId,
      durationSeconds: Number(d.videoMeta?.durationSeconds || 9999),
    }))
    .filter((q) => IDS_FILTER.size > 0 || !SKIP_IDS.has(q.noteId));
  if (VIDEOS_ONLY) {
    items.sort((a, b) => a.durationSeconds - b.durationSeconds);
  }
  return items;
}

// ---------- 最小 CDP 客户端（Node 22 原生 WebSocket，零依赖） ----------
class CDP {
  constructor(wsUrl) { this.id = 0; this.pending = new Map(); this.listeners = new Set(); this.ws = new WebSocket(wsUrl); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  open() {
    return new Promise((res, rej) => {
      this.ws.onopen = res; this.ws.onerror = rej;
      this.ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && this.pending.has(m.id)) {
          const { resolve, reject } = this.pending.get(m.id);
          this.pending.delete(m.id);
          m.error ? reject(new Error(m.error.message)) : resolve(m.result);
        } else if (m.method) {
          for (const fn of this.listeners) { try { fn(m); } catch {} }
        }
      };
    });
  }
  send(method, params = {}) { const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject })); }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const desc = r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error';
      throw new Error(desc);
    }
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

async function ensureBrowser() {
  const up = async () => { try { return await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { return null; } };
  if (await up()) return;
  if (!fs.existsSync(EDGE)) throw new Error(`找不到 Edge：${EDGE}（用 --edge 指定）`);
  fs.mkdirSync(PROFILE, { recursive: true });
  spawn(EDGE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', 'https://www.xiaohongshu.com/explore'], { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 40; i += 1) { if (await up()) return; await sleep(500); }
  throw new Error('Edge 调试端口未就绪');
}

async function openPage() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const t = await r.json();
  const cdp = new CDP(t.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  return cdp;
}

// 页面内提取：结构化 state 优先，DOM 兜底。只返回可序列化纯数据。
const EXTRACT = (id) => `(() => {
  try {
  const raw = (x) => (x && (x.__v_raw || x._rawValue || x)) || x;
  const unwrap = (x) => (x && typeof x === 'object' && ('_value' in x || 'value' in x)) ? (x._value ?? x.value) : x;
  const st = raw(window.__INITIAL_STATE__) || {};
  const map = raw(raw(st.note)?.noteDetailMap) || {};
  const entry = raw(map[${JSON.stringify(id)}]) || raw(Object.values(map)[0]);
  const n = raw(entry?.note);
  const text = document.body ? document.body.innerText : '';
  const hasCaptcha = /安全验证|请完成验证|拖动滑块|点击下方图片|人机验证/.test(text.slice(0, 600)) || /captcha|verify|login/i.test(location.href);
  const gone = /笔记不存在|暂时无法浏览|内容已被删除|该笔记已被删除|私密/.test(text.slice(0, 600));
  const user = raw(st.user) || {};
  const loggedInRaw = unwrap(user.loggedIn);
  const loggedIn = typeof loggedInRaw === 'boolean' ? loggedInRaw : (user.userInfo && unwrap(user.userInfo)?.userId ? true : undefined);
  const blocked = hasCaptcha || loggedIn === false;
  if (!n || (!n.title && !n.desc && !(n.imageList||[]).length && !n.video)) return { ready: false, blocked, hasCaptcha, gone, loggedIn, url: location.href };
  const fix = (u) => !u ? '' : u.startsWith('//') ? 'https:' + u : u.replace(/^http:/, 'https:');
  const images = (n.imageList || []).map((i) => fix(i.urlDefault || i.url || (i.infoList && i.infoList[0] && i.infoList[0].url))).filter(Boolean);
  let videoUrl = '';
  const stream = n.video && n.video.media && n.video.media.stream;
  if (stream) { const c = (stream.h264 || [])[0] || (stream.h265 || [])[0] || (stream.av1 || [])[0]; videoUrl = fix(c && (c.masterUrl || (c.backupUrls || [])[0])); }
  if (!videoUrl && n.video && n.video.consumer && n.video.consumer.originVideoKey) videoUrl = 'https://sns-video-bd.xhscdn.com/' + n.video.consumer.originVideoKey;
  if (!videoUrl && n.video) {
    try {
      const norm = JSON.stringify(n.video).split('\\\\/').join('/').split('\\\\u002F').join('/').split('\\\\u002f').join('/');
      const hIdx = norm.indexOf('https://sns-video');
      if (hIdx >= 0) {
        const end = norm.indexOf('"', hIdx);
        if (end > hIdx) videoUrl = fix(norm.slice(hIdx, end));
      }
    } catch {}
  }
  const dur = n.video && ((n.video.capa && n.video.capa.duration) || (n.video.media && n.video.media.video && n.video.media.video.duration / 1000));
  const tags = (n.tagList || []).map((t) => '#' + t.name);
  return { ready: true, blocked, gone, loggedIn, noteId: n.noteId || ${JSON.stringify(id)}, title: n.title || '', author: (n.user && (n.user.nickname || n.user.nickName)) || '',
    noteType: n.type === 'video' ? 'video' : 'normal', videoDuration: dur ? Math.round(dur) : null, text: n.desc || '', tags, images, videoUrl };
  } catch (err) {
    return { ready: false, blocked: false, gone: false, url: location.href, extractError: String(err && err.message || err) };
  }
})()`;

async function waitLogin(cdp) {
  await cdp.send('Page.navigate', { url: 'https://www.xiaohongshu.com/explore' });
  await sleep(3000);
  const t0 = Date.now();
  let warned = false;
  while (Date.now() - t0 < 180000) {
    const ok = await cdp.eval(`(() => {
      const raw = (x) => (x && (x.__v_raw || x._rawValue || x)) || x;
      const unwrap = (x) => (x && typeof x === 'object' && ('_value' in x || 'value' in x)) ? (x._value ?? x.value) : x;
      const s = raw(window.__INITIAL_STATE__) || {};
      const u = raw(s.user) || {};
      const li = unwrap(u.loggedIn);
      if (typeof li === 'boolean') return li;
      const ui = raw(unwrap(u.userInfo)) || {};
      return !!(ui.userId && !ui.guest);
    })()`).catch(() => false);
    if (ok) return true;
    if (!warned) { warned = true; console.log('⚠️ 未登录：请在弹出的 Edge 窗口里扫码登录（最长等 3 分钟，之后会复用该 profile）'); }
    await sleep(3000);
  }
  return false;
}

async function downloadVideo(noteId, url) {
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  const file = path.join(VIDEO_DIR, `${noteId}.mp4`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const res = await fetch(url, { headers: { Referer: 'https://www.xiaohongshu.com/', 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`video HTTP ${res.status}`);
  const mb = Number(res.headers.get('content-length') || 0) / 1048576;
  if (mb > MAX_VIDEO_MB) throw new Error(`video ${mb.toFixed(0)}MB 超过上限`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(file));
  return file;
}

async function main() {
  const queue = buildQueue();
  console.log(`待抓队列：${queue.length} 篇${COLLECTION ? `（${COLLECTION}）` : ''}`);
  if (flag('dry-run')) { queue.slice(0, LIMIT).forEach((q, i) => console.log(`${i + 1}. ${q.noteId} [${q.collectionId}] ${q.title}`)); return; }
  if (!queue.length) return;

  await ensureBrowser();
  const cdp = await openPage();
  const results = [];
  let stopReason = '';
  let capturedVideoUrls = [];
  cdp.on((m) => {
    if (m.method !== 'Network.responseReceived') return;
    const u = String(m.params?.response?.url || '');
    const ct = String(m.params?.response?.mimeType || '');
    if (/\.(png|jpg|jpeg|webp|gif)(\?|$)/i.test(u)) return;
    if (/^video\//i.test(ct) || /sns-video-[^/]*\.xhscdn\.com/i.test(u) || /\.mp4(\?|$)/i.test(u)) {
      if (u && !capturedVideoUrls.includes(u)) capturedVideoUrls.push(u);
    }
  });
  try {
    if (!(await waitLogin(cdp))) { console.log('❌ 3 分钟内未登录，已退出'); return; }
    for (const q of queue.slice(0, LIMIT)) {
      capturedVideoUrls = [];
      await cdp.send('Page.navigate', { url: q.url });
      let r = null;
      let lastErr = '';
      for (let i = 0; i < 30; i += 1) {           // 最多等 15s 渲染
        await sleep(500);
        r = await cdp.eval(EXTRACT(q.noteId)).catch((e) => { lastErr = e?.message || String(e); return null; });
        if (r && (r.ready || r.blocked || r.gone)) break;
      }
      if (!r || r.blocked || r.loggedIn === false) { stopReason = `疑似验证码/登录失效（${q.noteId} | hasCaptcha=${r?.hasCaptcha} loggedIn=${r?.loggedIn} url=${r?.url || ''} err=${lastErr}）`; break; }
      if (r.gone || !r.ready) { console.log(`- ${q.noteId} 不可访问/未渲染，跳过`); results.push({ noteId: q.noteId, status: 'unavailable' }); await sleep(jitter()); continue; }
      if (r.noteType === 'video' && !r.videoUrl) {
        await sleep(1500);
        if (capturedVideoUrls.length > 0) r.videoUrl = capturedVideoUrls[0];
      }
      let videoFile = '';
      if (flag('download-video') && r.noteType === 'video' && r.videoUrl) {
        try { videoFile = await downloadVideo(q.noteId, r.videoUrl); } catch (e) { console.log(`  视频下载失败 ${q.noteId}: ${e.message}`); }
      } else if (flag('download-video') && r.noteType === 'video' && !r.videoUrl) {
        console.log(`  未捕获到视频直链 ${q.noteId} (networkHits=${capturedVideoUrls.length})`);
      }
      results.push({ ...r, text: r.text, status: 'ok', videoFile: videoFile ? path.relative(ROOT, videoFile) : undefined });
      console.log(`✓ ${q.noteId} ${r.noteType} 图${r.images.length} 字${r.text.length} ${r.title.slice(0, 24)}`);
      await sleep(jitter());
    }
  } finally {
    cdp.close();
    const ok = results.filter((x) => x.status === 'ok');
      if (ok.length) {
      fs.mkdirSync(BATCH_DIR, { recursive: true });
      const out = path.join(BATCH_DIR, `xhs-${Date.now()}.json`);
      fs.writeFileSync(out, JSON.stringify(ok, null, 2));
      const ap = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'apply-xhs-batch.mjs'), out], { encoding: 'utf8' });
      console.log(`入库：${ap.stdout.trim() || ap.stderr.trim()}  （批次文件 ${path.relative(ROOT, out)}）`);
      // 若抓到了 videoUrl，安全回写 videoMeta.streamUrl，不覆盖已有字段
      const streamMap = new Map(ok.filter((x) => x.videoUrl).map((x) => [String(x.noteId).toLowerCase(), x.videoUrl]));
      if (streamMap.size > 0) {
        const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
        let patched = 0;
        for (const d of docs) {
          const nid = noteIdOf(d.originalUrl);
          if (nid && streamMap.has(nid)) {
            d.videoMeta = { ...(d.videoMeta || {}), streamUrl: streamMap.get(nid) };
            patched += 1;
          }
        }
        if (patched > 0) {
          const tmp = `${DOCS_FILE}.tmp-${process.pid}`;
          fs.writeFileSync(tmp, JSON.stringify(docs, null, 2), 'utf8');
          fs.renameSync(tmp, DOCS_FILE);
          console.log(`回写 streamUrl：${patched} 篇`);
        }
      }
    }
    if (stopReason) console.log(`🛑 已停止：${stopReason}。请人工处理后再继续，脚本不会绕过。`);
  }
}

main().catch((e) => { console.error('失败：', e.message); process.exit(1); });
