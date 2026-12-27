import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_FILE = path.join(ROOT, 'server', 'data', 'documents.json');
const MEDIA_MAP_FILE = path.join(ROOT, 'server', 'data', 'r2-media-map.json');
const TMP_DIR = path.join(ROOT, '.tmp-test');
const TMP_MEDIA_DIR = path.join(TMP_DIR, 'media');
const FEED_FILE = path.join(TMP_DIR, 'feed.json');
const R2_BUCKET_PREFIX = 'r2:my-public-assets';
const R2_CDN_BASE = 'https://img.jackeylove.me';
const FREE_TIER_CEILING_BYTES = 9 * 1024 * 1024 * 1024; // 9 GB headroom under 10 GB

const MIRROR_HOSTS = new Set([
  'pbs.twimg.com',
  'ton.twimg.com',
  'video.twimg.com',
  'lilianweng.github.io',
  'raw.githubusercontent.com',
  'github.io',
  'medium.com',
  'miro.medium.com',
  'substackcdn.com',
  'arxiv.org',
  'anthropic.com',
  'openai.com',
]);

const args = new Set(process.argv.slice(2));
const mirrorAllImages = args.has('--all-images');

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

function shouldMirror(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.startsWith('http')) return false;
  if (rawUrl.startsWith(`${R2_CDN_BASE}/folio/`)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (mirrorAllImages) return true;
    if (MIRROR_HOSTS.has(host)) return true;
    if (host.endsWith('.github.io') || host.endsWith('.twimg.com')) return true;
    return false;
  } catch {
    return false;
  }
}

function extFromResponse(urlStr, contentType = '') {
  const ct = String(contentType).toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  try {
    const p = new URL(urlStr).pathname.toLowerCase();
    if (p.endsWith('.webp')) return 'webp';
    if (p.endsWith('.png')) return 'png';
    if (p.endsWith('.gif')) return 'gif';
    if (p.endsWith('.jpeg') || p.endsWith('.jpg')) return 'jpg';
  } catch {
    // fallback below
  }
  return 'jpg';
}

function collectMirrorCandidates(docs) {
  const set = new Set();
  for (const doc of docs) {
    const cover = unwrapProxyUrl(doc.coverImageUrl);
    if (shouldMirror(cover)) set.add(cover);
    for (const b of doc.blocks || []) {
      if (b.type === 'figure' && b.imageUrl) {
        const u = unwrapProxyUrl(b.imageUrl);
        if (shouldMirror(u)) set.add(u);
      } else if (b.type === 'hero_gallery' && Array.isArray(b.slides)) {
        for (const s of b.slides) {
          const u = unwrapProxyUrl(s.imageUrl);
          if (shouldMirror(u)) set.add(u);
        }
      }
    }
  }
  return [...set];
}

function loadMediaMap() {
  if (!fs.existsSync(MEDIA_MAP_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(MEDIA_MAP_FILE, 'utf8')) || {};
  } catch {
    return {};
  }
}

function saveMediaMap(map) {
  fs.mkdirSync(path.dirname(MEDIA_MAP_FILE), { recursive: true });
  fs.writeFileSync(MEDIA_MAP_FILE, JSON.stringify(map, null, 2), 'utf8');
}

async function downloadOne(urlStr, outDir) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(urlStr, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) {
      return { ok: false, url: urlStr, error: `HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100) {
      return { ok: false, url: urlStr, error: 'empty body' };
    }
    const ext = extFromResponse(urlStr, res.headers.get('content-type') || '');
    const hash = crypto.createHash('sha1').update(urlStr).digest('hex').slice(0, 20);
    const filename = `${hash}.${ext}`;
    fs.writeFileSync(path.join(outDir, filename), buf);
    return {
      ok: true,
      url: urlStr,
      filename,
      bytes: buf.length,
      cdnUrl: `${R2_CDN_BASE}/folio/media/${filename}`,
    };
  } catch (err) {
    return {
      ok: false,
      url: urlStr,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function downloadBatch(urls, outDir, concurrency = 6) {
  const results = [];
  let cursor = 0;
  async function worker() {
    while (cursor < urls.length) {
      const idx = cursor++;
      results[idx] = await downloadOne(urls[idx], outDir);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, () => worker()));
  return results;
}

function rewriteDocUrls(doc, mediaMap) {
  const mapUrl = (raw) => {
    const u = unwrapProxyUrl(raw);
    return mediaMap[u] || u;
  };
  const blocks = (doc.blocks || []).map((b) => {
    if (b.type === 'figure' && b.imageUrl) {
      return { ...b, imageUrl: mapUrl(b.imageUrl) };
    }
    if (b.type === 'hero_gallery' && Array.isArray(b.slides)) {
      return {
        ...b,
        slides: b.slides.map((s) => ({ ...s, imageUrl: mapUrl(s.imageUrl) })),
      };
    }
    return b;
  });
  return {
    ...doc,
    coverImageUrl: mapUrl(doc.coverImageUrl),
    blocks,
  };
}

function checkBucketRoom(additionalBytes) {
  const sizeOut = execFileSync('rclone', ['size', R2_BUCKET_PREFIX, '--json'], {
    encoding: 'utf8',
    timeout: 30000,
  });
  const bucketStats = JSON.parse(sizeOut);
  const currentBytes = bucketStats.bytes || 0;
  const projected = currentBytes + additionalBytes;
  if (projected >= FREE_TIER_CEILING_BYTES) {
    throw new Error(
      `R2 桶容量接近 10GB 免费上限（当前 ${(currentBytes / 1e9).toFixed(2)} GB，预计 ${(projected / 1e9).toFixed(2)} GB），已中止上传`
    );
  }
  return currentBytes;
}

async function main() {
  if (!fs.existsSync(DOCS_FILE)) {
    throw new Error(`找不到本地数据仓：${DOCS_FILE}`);
  }

  const rawDocs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const docs = Array.isArray(rawDocs) ? rawDocs : [];
  const mediaMap = loadMediaMap();
  const candidates = collectMirrorCandidates(docs);
  const pending = candidates.filter((u) => !mediaMap[u]);

  fs.rmSync(TMP_MEDIA_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_MEDIA_DIR, { recursive: true });

  let newlyUploaded = 0;
  let newMediaBytes = 0;
  let failed = 0;
  let sampleCdnUrl = Object.values(mediaMap)[0] || '';
  const pendingMapUpdates = {};

  if (pending.length > 0) {
    const dlResults = await downloadBatch(pending, TMP_MEDIA_DIR, 6);
    for (const r of dlResults) {
      if (r.ok) {
        pendingMapUpdates[r.url] = r.cdnUrl;
        newlyUploaded++;
        newMediaBytes += r.bytes;
        if (!sampleCdnUrl) sampleCdnUrl = r.cdnUrl;
      } else {
        failed++;
      }
    }
  }

  // 生成重写后的 feed.json（先用合并后的 map）
  const nextMap = { ...mediaMap, ...pendingMapUpdates };
  const cloudDocs = docs.map((d) => rewriteDocUrls(d, nextMap));
  const payload = JSON.stringify(
    {
      version: '0.3.0',
      updatedAt: new Date().toISOString(),
      count: cloudDocs.length,
      documents: cloudDocs,
    },
    null,
    0
  );
  const feedBytes = Buffer.byteLength(payload, 'utf8');

  // 1. 免费额度预检：严格控制在 9 GB 安全红线内
  const currentBucketBytes = checkBucketRoom(newMediaBytes + feedBytes);

  try {
    // 2. 批量上传新增镜像图片
    if (newlyUploaded > 0) {
      execFileSync(
        'rclone',
        [
          'copy',
          TMP_MEDIA_DIR,
          `${R2_BUCKET_PREFIX}/folio/media`,
          '--transfers',
          '8',
          '--header-upload',
          'Cache-Control: public, max-age=31536000, immutable',
        ],
        { encoding: 'utf8', timeout: 180000 }
      );
      saveMediaMap(nextMap);
    }

    // 3. 上传 feed.json
    fs.mkdirSync(TMP_DIR, { recursive: true });
    fs.writeFileSync(FEED_FILE, payload, 'utf8');
    execFileSync(
      'rclone',
      [
        'copyto',
        FEED_FILE,
        `${R2_BUCKET_PREFIX}/folio/feed.json`,
        '--header-upload',
        'Content-Type: application/json; charset=utf-8',
        '--header-upload',
        'Cache-Control: no-store',
      ],
      { encoding: 'utf8', timeout: 60000 }
    );

    const mirroredTotal = candidates.filter((u) => !!nextMap[u]).length;
    console.log(
      JSON.stringify({
        ok: true,
        url: `${R2_CDN_BASE}/folio/feed.json`,
        count: cloudDocs.length,
        bytes: feedBytes,
        candidates: candidates.length,
        mirroredTotal,
        newlyUploaded,
        newMediaMB: Number((newMediaBytes / (1024 * 1024)).toFixed(2)),
        failed,
        sampleCdnUrl,
        bucketUsedMB: Number(((currentBucketBytes + newMediaBytes) / (1024 * 1024)).toFixed(1)),
      })
    );
  } finally {
    fs.rmSync(TMP_MEDIA_DIR, { recursive: true, force: true });
    try {
      if (fs.existsSync(FEED_FILE)) fs.unlinkSync(FEED_FILE);
    } catch {
      // ignore cleanup error
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
