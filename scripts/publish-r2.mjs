import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_FILE = path.join(ROOT, 'server', 'data', 'documents.json');
const TMP_DIR = path.join(ROOT, '.tmp-test');
const FEED_FILE = path.join(TMP_DIR, 'feed.json');
const UPLOAD_SCRIPT = path.join(
  os.homedir(),
  '.gemini',
  'config',
  'skills',
  'r2-upload',
  'scripts',
  'upload_r2.py'
);
const FREE_TIER_CEILING_BYTES = 9 * 1024 * 1024 * 1024; // 9 GB headroom under 10 GB

function unwrapProxyUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  const idx = rawUrl.indexOf('/api/image-proxy?url=');
  if (idx === -1) return rawUrl;
  try {
    const parsed = new URL(rawUrl, 'http://127.0.0.1:8787');
    return parsed.searchParams.get('url') || rawUrl;
  } catch {
    return rawUrl;
  }
}

function sanitizeDocForCloud(doc) {
  const blocks = (doc.blocks || []).map((b) => {
    if (b.type === 'figure' && b.imageUrl) {
      return { ...b, imageUrl: unwrapProxyUrl(b.imageUrl) };
    }
    if (b.type === 'hero_gallery' && Array.isArray(b.slides)) {
      return {
        ...b,
        slides: b.slides.map((s) => ({ ...s, imageUrl: unwrapProxyUrl(s.imageUrl) })),
      };
    }
    return b;
  });
  return {
    ...doc,
    coverImageUrl: unwrapProxyUrl(doc.coverImageUrl),
    blocks,
  };
}

function main() {
  if (!fs.existsSync(DOCS_FILE)) {
    throw new Error(`找不到本地数据仓：${DOCS_FILE}`);
  }
  if (!fs.existsSync(UPLOAD_SCRIPT)) {
    throw new Error(`找不到 R2 上传脚本：${UPLOAD_SCRIPT}`);
  }

  const rawDocs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const docs = (Array.isArray(rawDocs) ? rawDocs : []).map(sanitizeDocForCloud);
  const payload = JSON.stringify(
    {
      version: '0.2.1',
      updatedAt: new Date().toISOString(),
      count: docs.length,
      documents: docs,
    },
    null,
    0
  );

  // 1. 免费额度预检：严格控制在 9 GB 安全红线内
  const sizeOut = execFileSync('rclone', ['size', 'r2:my-public-assets', '--json'], {
    encoding: 'utf8',
    timeout: 30000,
  });
  const bucketStats = JSON.parse(sizeOut);
  const projected = (bucketStats.bytes || 0) + Buffer.byteLength(payload, 'utf8');
  if (projected >= FREE_TIER_CEILING_BYTES) {
    throw new Error(
      `R2 桶容量接近 10GB 免费上限（当前 ${(bucketStats.bytes / 1e9).toFixed(2)} GB），已中止上传`
    );
  }

  // 2. 写入临时 feed.json 并上传至 https://img.jackeylove.me/folio/feed.json
  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.writeFileSync(FEED_FILE, payload, 'utf8');
  try {
    const uploadOut = execFileSync(
      'python',
      [UPLOAD_SCRIPT, '--prefix', 'folio/', '--keep-name', FEED_FILE],
      { encoding: 'utf8', timeout: 60000 }
    );
    const urlMatch = uploadOut.match(/https?:\/\/\S+feed\.json/);
    const url = urlMatch ? urlMatch[0] : 'https://img.jackeylove.me/folio/feed.json';
    const result = {
      ok: true,
      url,
      count: docs.length,
      bytes: Buffer.byteLength(payload, 'utf8'),
      bucketUsedMB: Number(((bucketStats.bytes || 0) / (1024 * 1024)).toFixed(1)),
    };
    console.log(JSON.stringify(result));
  } finally {
    try {
      if (fs.existsSync(FEED_FILE)) fs.unlinkSync(FEED_FILE);
    } catch {
      // 忽略清理失败
    }
  }
}

main();
