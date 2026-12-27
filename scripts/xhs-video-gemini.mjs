#!/usr/bin/env node
/**
 * 通过本机 Magpie 网关（默认 gemini-web/gemini-neon，可切 gemini-web/gemini-helium）
 * 不下载视频，直接把小红书视频帖子链接（附已有标题/作者/简介/标签）发给模型做形式化总结。
 *
 * 用法：
 *   node scripts/xhs-video-gemini.mjs --dry-run
 *   node scripts/xhs-video-gemini.mjs --limit 1 --model gemini-web/gemini-neon
 *   node scripts/xhs-video-gemini.mjs --id <noteId> --model gemini-web/gemini-helium --delay 15000
 *   node scripts/xhs-video-gemini.mjs --collection col-ideas-tools --limit 2
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_FILE = path.join(ROOT, 'server', 'data', 'documents.json');

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const MODEL = String(opt('model', 'gemini-web/gemini-neon'));
const BASE_URL = String(opt('base-url', process.env.FOLIO_AI_BASE_URL || 'http://127.0.0.1:3425/v1')).replace(/\/+$/, '');
const API_KEY = String(process.env.FOLIO_AI_KEY || process.env.MAGPIE_GATEWAY_KEY || '');
const LIMIT = Math.max(1, Number(opt('limit', 1)));
const DELAY_MS = Math.max(5000, Number(opt('delay', 15000)));
const ONLY_ID = String(opt('id', '')).trim().toLowerCase();
const COLLECTION = String(opt('collection', '')).trim();
const TIMEOUT_MS = Number(opt('timeout-ms', 120000));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const noteIdOf = (u = '') => (String(u).match(/\/explore\/([0-9a-f]{24})/i) || [])[1]?.toLowerCase() || '';

function extractJson(rawText = '') {
  const s = String(rawText).trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function existingTextOf(doc) {
  return (doc.blocks || [])
    .filter((b) => ['paragraph', 'heading', 'quote'].includes(b.type))
    .map((b) => String(b.text || '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 1200);
}

async function summarizeVideoByUrl(doc) {
  const url = String(doc.originalUrl || '');
  const desc = existingTextOf(doc);
  const tags = Array.isArray(doc.tags) ? doc.tags.join(' ') : '';
  const duration = doc.videoMeta?.durationSeconds ? `${doc.videoMeta.durationSeconds} 秒` : '未知';

  const prompt = [
    '请尝试访问并阅读下面这个小红书视频笔记链接，给出形式化、结构化的精读总结：',
    `- 链接：${url}`,
    `- 标题：${doc.title || '（无标题）'}`,
    `- 作者：${doc.author || '（未知）'}`,
    `- 时长：${duration}`,
    tags ? `- 标签：${tags}` : '',
    desc ? `- 已采集到的简介/正文：\n${desc}` : '',
    '',
    '重要约束：',
    '1. 如果你无法实际访问小红书页面或看不到视频/字幕内容，请务必只返回下面 JSON，严禁根据标题或简介脑补编造视频细节：',
    '{"cannotReadVideo": true, "reason": "说明具体原因"}',
    '2. 如果你确实能够访问并读取视频内容，请只返回严格 JSON（不要多余解释文字）：',
    '{"cannotReadVideo": false, "summary": "一段话核心总结", "tldr": ["要点1", "要点2", "要点3"], "chapters": [{"time": "00:00", "title": "章节标题"}], "sections": [{"heading": "小节标题", "body": "详细要点与关键信息"}]}',
  ]
    .filter((line) => line !== '')
    .join('\n');

  const headers = { 'Content-Type': 'application/json' };
  if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = Date.now();
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers,
      signal: ctrl.signal,
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 1800,
        stream: false,
      }),
    });
    const elapsedMs = Date.now() - t0;
    const raw = await res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, elapsedMs, raw: raw.slice(0, 1200) };
    }
    let json = null;
    try {
      json = JSON.parse(raw);
    } catch {
      return { ok: false, status: res.status, elapsedMs, raw: raw.slice(0, 1200) };
    }
    const content = json?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map((c) => c.text || '').join('') : String(content || '');
    const parsed = extractJson(text);
    return {
      ok: true,
      status: res.status,
      elapsedMs,
      model: json?.model || MODEL,
      text,
      parsed,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  if (!fs.existsSync(DOCS_FILE)) {
    console.error('未找到 server/data/documents.json');
    process.exit(1);
  }
  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const queue = docs
    .filter((d) => d.source === 'xiaohongshu' && d.mediaType === 'video' && d.videoMeta?.transcriptStatus !== 'ready')
    .filter((d) => !COLLECTION || d.collectionId === COLLECTION)
    .map((d) => ({ noteId: noteIdOf(d.originalUrl), doc: d }))
    .filter((item) => item.noteId && (!ONLY_ID || item.noteId === ONLY_ID));

  console.log(`待总结视频链接：${queue.length} 篇（model=${MODEL}, limit=${LIMIT}, delay=${DELAY_MS}ms）`);
  if (flag('dry-run')) {
    queue.slice(0, LIMIT).forEach((q, i) => {
      console.log(`${i + 1}. ${q.noteId} [${q.doc.collectionId}] ${q.doc.title || '（无标题）'}`);
    });
    return;
  }
  if (!queue.length) return;

  let updated = 0;
  const count = Math.min(LIMIT, queue.length);
  for (let i = 0; i < count; i += 1) {
    const item = queue[i];
    console.log(`\n[${i + 1}/${count}] 请求总结 ${item.noteId} ${item.doc.title || '（无标题）'}`);
    const out = await summarizeVideoByUrl(item.doc);
    if (!out.ok) {
      console.log(`❌ 请求失败 HTTP ${out.status} (${out.elapsedMs}ms): ${out.raw}`);
      continue;
    }
    console.log(`返回 (${out.elapsedMs}ms, model=${out.model}):\n${out.text.slice(0, 1500)}`);
    if (!out.parsed) {
      console.log('⚠️ 未能解析为严格 JSON，未改写 documents.json');
      continue;
    }
    if (out.parsed.cannotReadVideo) {
      console.log(`⚠️ 模型明确反馈无法访问/读取视频：${out.parsed.reason || '未说明原因'}`);
      continue;
    }

    const doc = item.doc;
    const newBlocks = [...(doc.blocks || [])];
    const hasHeading = newBlocks.some((b) => b.type === 'heading' && String(b.text || '').includes('视频精读'));
    if (!hasHeading) {
      newBlocks.push({ id: `vid-h-${item.noteId}`, type: 'heading', level: 2, text: '视频精读总结' });
    }
    if (out.parsed.summary) {
      newBlocks.push({ id: `vid-sum-${item.noteId}`, type: 'paragraph', text: String(out.parsed.summary) });
    }
    if (Array.isArray(out.parsed.sections)) {
      out.parsed.sections.forEach((sec, idx) => {
        if (sec?.heading) {
          newBlocks.push({ id: `vid-sh-${item.noteId}-${idx}`, type: 'heading', level: 3, text: String(sec.heading) });
        }
        if (sec?.body) {
          newBlocks.push({ id: `vid-sb-${item.noteId}-${idx}`, type: 'paragraph', text: String(sec.body) });
        }
      });
    }
    doc.blocks = newBlocks;
    if (Array.isArray(out.parsed.tldr) && out.parsed.tldr.length > 0) {
      doc.tldr = out.parsed.tldr.map((t) => String(t)).slice(0, 5);
    }
    doc.videoMeta = {
      ...(doc.videoMeta || { durationSeconds: 0 }),
      chapters: Array.isArray(out.parsed.chapters) ? out.parsed.chapters : doc.videoMeta?.chapters,
      transcriptStatus: 'ready',
    };
    updated += 1;

    if (i < count - 1) {
      await sleep(DELAY_MS);
    }
  }

  if (updated > 0) {
    const tmp = `${DOCS_FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(docs, null, 2), 'utf8');
    fs.renameSync(tmp, DOCS_FILE);
    console.log(`\n✅ 已写回 ${updated} 篇视频精读结果到 documents.json`);
  }
}

main().catch((e) => {
  console.error('失败：', e.message);
  process.exit(1);
});
