import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_FILE = path.resolve(__dirname, '..', 'server', 'data', 'documents.json');
const BASE_ORIGIN = process.env.FOLIO_BASE_ORIGIN || 'http://127.0.0.1:8787';

function extractNoteId(url = '') {
  const m = String(url).match(/\/explore\/([0-9a-f]{16,32})/i) || String(url).match(/\/item\/([0-9a-f]{16,32})/i);
  return m ? m[1].toLowerCase() : '';
}

function makeProxyImageUrl(rawImgUrl) {
  if (!rawImgUrl) return '';
  let normalized = String(rawImgUrl).trim();
  if (normalized.startsWith('//')) normalized = `https:${normalized}`;
  if (!/^https?:\/\//i.test(normalized)) return '';
  if (normalized.includes('/api/image-proxy?url=')) return normalized;
  return `${BASE_ORIGIN}/api/image-proxy?url=${encodeURIComponent(normalized)}`;
}

function cleanXhsText(text = '') {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/#[^#\s]+\[话题\]#/g, (m) => m.replace(/\[话题\]#/g, ''))
    .trim();
}

function atomicWrite(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

function main() {
  const inputPath = process.argv[2];
  const rawInput = inputPath ? fs.readFileSync(path.resolve(inputPath), 'utf8') : fs.readFileSync(0, 'utf8');
  const items = JSON.parse(rawInput);
  if (!Array.isArray(items)) {
    throw new Error('输入必须是 JSON 数组');
  }

  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const byNoteId = new Map();
  const byUrl = new Map();
  docs.forEach((d, idx) => {
    const nid = extractNoteId(d.originalUrl);
    if (nid) byNoteId.set(nid, idx);
    if (d.originalUrl) byUrl.set(d.originalUrl, idx);
  });

  let upgraded = 0;
  let videoMarked = 0;
  let skipped = 0;
  let notFound = 0;

  for (const item of items) {
    const nid = String(item.noteId || extractNoteId(item.originalUrl || '')).toLowerCase();
    const idx = (nid && byNoteId.has(nid)) ? byNoteId.get(nid) : byUrl.get(item.originalUrl);
    if (idx == null) {
      notFound += 1;
      continue;
    }

    const doc = docs[idx];
    const nextTitle = String(item.title || doc.title || '').trim() || doc.title;
    const cleanText = cleanXhsText(item.text || '');
    const rawImages = Array.isArray(item.images) ? item.images.filter(Boolean) : [];
    const uniqueRawImages = [...new Set(rawImages)];
    const proxiedImages = uniqueRawImages.map(makeProxyImageUrl).filter(Boolean);
    const noteType = String(item.noteType || '').toLowerCase();

    const hasMeaningfulGain = cleanText.length > nextTitle.length + 15 || proxiedImages.length >= 2;
    const isVideo = noteType === 'video';
    if (!hasMeaningfulGain && !isVideo) {
      skipped += 1;
      continue;
    }

    const blocks = [];
    if (proxiedImages.length >= 2) {
      blocks.push({
        id: `${doc.id}-gallery`,
        type: 'hero_gallery',
        slides: proxiedImages.map((url, i) => ({
          id: `${doc.id}-slide-${i}`,
          imageUrl: url,
          title: i === 0 ? nextTitle.slice(0, 32) : `图 ${i + 1}`,
          caption: '',
        })),
      });
    } else if (proxiedImages.length === 1) {
      blocks.push({
        id: `${doc.id}-img-0`,
        type: 'figure',
        imageUrl: proxiedImages[0],
        caption: '',
      });
    } else if (isVideo && doc.coverImageUrl) {
      blocks.push({
        id: `${doc.id}-img-0`,
        type: 'figure',
        imageUrl: doc.coverImageUrl,
        caption: '视频封面（待提取字幕/关键帧）',
      });
    }

    const paragraphs = cleanText
      .split(/\n{1,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    paragraphs.forEach((p, i) => {
      blocks.push({
        id: `${doc.id}-p-${i}`,
        type: 'paragraph',
        text: p,
      });
    });

    const nextTags = (doc.tags || []).filter((t) => t !== '仅卡片摘要');
    if (isVideo && !nextTags.includes('视频笔记')) nextTags.push('视频笔记');

    const totalChars = cleanText.length;
    const summaryText = paragraphs.find((p) => p !== nextTitle) || paragraphs[0] || nextTitle;
    const nextVideoMeta = isVideo
      ? {
          ...(doc.videoMeta || {}),
          durationSeconds: Number(item.videoDuration) || doc.videoMeta?.durationSeconds || 0,
          ...(item.videoUrl ? { streamUrl: String(item.videoUrl) } : {}),
          transcriptStatus: doc.videoMeta?.transcriptStatus || 'pending',
        }
      : doc.videoMeta;

    docs[idx] = {
      ...doc,
      title: nextTitle,
      author: String(item.author || doc.author || '').trim() || doc.author,
      subtitle: `${summaryText.slice(0, 120)}${summaryText.length > 120 ? '…' : ''}`,
      coverImageUrl: proxiedImages[0] || doc.coverImageUrl,
      readingMinutes: Math.max(1, Math.round(totalChars / 300) + (proxiedImages.length >= 3 ? 1 : 0)),
      tldr: paragraphs.slice(0, 3).map((p) => p.slice(0, 120)),
      blocks: blocks.length > 0 ? blocks : doc.blocks,
      tags: nextTags,
      mediaType: isVideo ? 'video' : 'gallery_post',
      ...(nextVideoMeta ? { videoMeta: nextVideoMeta } : {}),
    };
    if (isVideo && !hasMeaningfulGain) videoMarked += 1;
    else upgraded += 1;
  }

  if (upgraded > 0 || videoMarked > 0) {
    atomicWrite(DOCS_FILE, JSON.stringify(docs, null, 2));
  }

  console.log(JSON.stringify({ totalInput: items.length, upgraded, videoMarked, skipped, notFound }));
}

main();
