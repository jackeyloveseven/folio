#!/usr/bin/env node
/**
 * 视频笔记「零 AI 额度」本地转写：ffmpeg 抽音轨 → 本地 whisper → 写回文档。
 *
 * 前置（一次性，本脚本不会替你安装）：
 *   winget install Gyan.FFmpeg
 *   pip install whisper-ctranslate2        # faster-whisper 的 CLI，CPU 可跑，GPU 更快
 *
 * 流程：xhs-crawl.mjs --download-video 把 mp4 缓存到 server/data/video-cache/<noteId>.mp4，
 *       本脚本扫描 videoMeta.transcriptStatus === 'pending' 且已有缓存的文档，转写后
 *       把文本作为「视频转写」段落追加进 blocks，并置 transcriptStatus = 'ready'。
 *
 * 用法：node scripts/xhs-transcribe.mjs [--model small] [--limit 10] [--keep-audio]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_FILE = path.join(ROOT, 'server', 'data', 'documents.json');
const VIDEO_DIR = path.join(ROOT, 'server', 'data', 'video-cache');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const MODEL = opt('model', 'small');
const LIMIT = Number(opt('limit', 10));
const has = (cmd) => spawnSync(cmd, ['--help'], { encoding: 'utf8', shell: true }).status === 0;
const noteIdOf = (u = '') => (String(u).match(/\/explore\/([0-9a-f]{24})/i) || [])[1]?.toLowerCase() || '';

if (!has('ffmpeg')) { console.error('缺少 ffmpeg：winget install Gyan.FFmpeg'); process.exit(1); }
const whisper = ['whisper-ctranslate2', 'whisper'].find(has);
if (!whisper) { console.error('缺少本地 whisper：pip install whisper-ctranslate2'); process.exit(1); }

const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
const todo = docs
  .map((d, idx) => ({ d, idx, id: noteIdOf(d.originalUrl) }))
  .filter(({ d, id }) => d.mediaType === 'video' && d.videoMeta?.transcriptStatus !== 'ready' && id && fs.existsSync(path.join(VIDEO_DIR, `${id}.mp4`)))
  .slice(0, LIMIT);
console.log(`待转写：${todo.length} 个（whisper=${whisper}, model=${MODEL}）`);

for (const { d, idx, id } of todo) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-asr-'));
  const wav = path.join(tmp, `${id}.wav`);
  const ff = spawnSync('ffmpeg', ['-y', '-i', path.join(VIDEO_DIR, `${id}.mp4`), '-vn', '-ac', '1', '-ar', '16000', wav], { encoding: 'utf8' });
  if (ff.status !== 0) { console.log(`✗ ${id} ffmpeg 失败`); continue; }
  const wh = spawnSync(whisper, [wav, '--model', MODEL, '--language', 'zh', '--output_format', 'txt', '--output_dir', tmp], { encoding: 'utf8', shell: true });
  const txt = path.join(tmp, `${id}.txt`);
  if (wh.status !== 0 || !fs.existsSync(txt)) { console.log(`✗ ${id} whisper 失败：${(wh.stderr || '').slice(-200)}`); continue; }
  const text = fs.readFileSync(txt, 'utf8').trim();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!text) { console.log(`✗ ${id} 转写为空（可能无人声）`); continue; }

  const paras = text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const blocks = (d.blocks || []).filter((b) => !String(b.id || '').includes('-asr-'));
  blocks.push({ id: `${d.id}-asr-h`, type: 'paragraph', text: '【视频转写 · 本地 Whisper 自动生成，可能有错字】' });
  paras.forEach((p, i) => blocks.push({ id: `${d.id}-asr-${i}`, type: 'paragraph', text: p }));
  docs[idx] = { ...d, blocks, videoMeta: { ...(d.videoMeta || {}), transcriptStatus: 'ready' } };
  console.log(`✓ ${id} 转写 ${text.length} 字`);
}

const tmpFile = `${DOCS_FILE}.tmp-${process.pid}`;
fs.writeFileSync(tmpFile, JSON.stringify(docs, null, 2), 'utf8');
fs.renameSync(tmpFile, DOCS_FILE);
