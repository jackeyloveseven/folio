import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_FILE = path.resolve(__dirname, '..', 'server', 'data', 'documents.json');

const TAG_INCOMPLETE = process.argv.includes('--tag-incomplete');

if (!fs.existsSync(DOCS_FILE)) {
  console.error('未找到 server/data/documents.json');
  process.exit(1);
}

const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
const report = {
  total: docs.length,
  bySource: {},
  xShowMoreCount: 0,
  xDegenerateTitleCount: 0,
  xWithImages: 0,
  xZeroImageLongDocs: 0,
  codeBlocksTotal: 0,
  englishWithoutBilingual: 0,
  hasBilingual: 0,
  xhsFullBody: 0,
  xhsVideoCount: 0,
  xhsCardOnly: 0,
  incompleteXhsPercent: 0,
  taggedIncompleteNow: 0,
  duplicateUrls: 0,
  trailingWhitespaceCount: 0,
  danglingPunctCount: 0,
  noTerminalPunctCount: 0,
  noTerminalBySource: {},
};

const seenUrls = new Set();
const showMoreSamples = [];
const englishSamples = [];
const danglingSamples = [];
const goodEndRe = /[。！？.!?~～”"'」』）》】）)\]}✨🔥💡👍❤️🎉🤔👇🚀]$/;
const badPunctRe = /[，,、：:；;（(\[【《「『\-—]$/;

for (const d of docs) {
  report.bySource[d.source] = (report.bySource[d.source] || 0) + 1;
  if (seenUrls.has(d.originalUrl)) report.duplicateUrls += 1;
  seenUrls.add(d.originalUrl);

  const blocks = d.blocks || [];
  const fullText = blocks.map((b) => b.text || b.en || b.zh || '').join('\n').trim();
  const imgCount = blocks.reduce(
    (acc, b) => acc + (b.type === 'hero_gallery' ? b.slides?.length || 0 : b.type === 'figure' ? 1 : 0),
    0
  );
  report.codeBlocksTotal += blocks.filter((b) => b.type === 'code').length;

  if (d.hasBilingual) report.hasBilingual += 1;

  if (d.source === 'x_thread') {
    if (imgCount > 0) report.xWithImages += 1;
    else if (fullText.length > 1000) report.xZeroImageLongDocs += 1;
    if (/\bShow more\b/i.test(fullText)) {
      report.xShowMoreCount += 1;
      showMoreSamples.push(`${d.title.slice(0, 30)} (${d.originalUrl})`);
    }
    if (/^(Article|X 收藏推文)$/i.test(String(d.title || '').trim())) {
      report.xDegenerateTitleCount += 1;
    }
  }

  if (d.source === 'xiaohongshu') {
    const isVideo = d.mediaType === 'video' || (Array.isArray(d.tags) && d.tags.includes('视频笔记'));
    if (isVideo) {
      report.xhsVideoCount += 1;
    } else if (fullText.length <= (d.title || '').length + 15 && imgCount <= 1) {
      report.xhsCardOnly += 1;
      if (TAG_INCOMPLETE) {
        const tags = Array.isArray(d.tags) ? d.tags : [];
        if (!tags.includes('仅卡片摘要')) {
          d.tags = [...tags, '仅卡片摘要'];
          report.taggedIncompleteNow += 1;
        }
      }
    } else {
      report.xhsFullBody += 1;
    }
  }

  const ascii = (fullText.match(/[A-Za-z]/g) || []).length;
  const cjk = (fullText.match(/[\u4e00-\u9fff]/g) || []).length;
  if (!d.hasBilingual && ascii > 80 && ascii / Math.max(1, ascii + cjk * 2) > 0.55) {
    report.englishWithoutBilingual += 1;
    englishSamples.push(`${d.source}: ${d.title.slice(0, 42)}`);
  }

  if (d.mediaType !== 'video') {
    const textBlocks = blocks.filter((b) =>
      ['paragraph', 'heading', 'quote', 'thread_step', 'bilingual', 'callout', 'code'].includes(b.type)
    );
    if (textBlocks.length > 0) {
      const lastB = textBlocks[textBlocks.length - 1];
      const rawLast =
        lastB.type === 'bilingual'
          ? lastB.zh || lastB.en || ''
          : lastB.type === 'callout'
            ? (lastB.items || []).slice(-1)[0] || ''
            : lastB.type === 'code'
              ? lastB.code || ''
              : lastB.text || '';
      if (/\s+$/.test(rawLast)) report.trailingWhitespaceCount += 1;

      const allLines = textBlocks
        .map((b) => {
          if (b.type === 'bilingual') return b.zh || b.en || '';
          if (b.type === 'callout') return (b.items || []).join('\n');
          if (b.type === 'code') return '[CODE_BLOCK]';
          return b.text || '';
        })
        .join('\n')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const proseLines = [...allLines];
      while (proseLines.length > 0 && /^(#[^\s#]+\s*)+$/.test(proseLines[proseLines.length - 1])) {
        proseLines.pop();
      }
      const lastProse = (proseLines[proseLines.length - 1] || '')
        .replace(/(\s*#[^\s#]+)+$/g, '')
        .trim();
      if (lastProse && lastProse !== '[CODE_BLOCK]' && !/https?:\/\/\S+$/.test(lastProse)) {
        if (badPunctRe.test(lastProse)) {
          report.danglingPunctCount += 1;
          danglingSamples.push(`${d.source}: ${String(d.title || '').slice(0, 32)} | 结尾: ${lastProse.slice(-30)}`);
        } else if (!goodEndRe.test(lastProse)) {
          report.noTerminalPunctCount += 1;
          report.noTerminalBySource[d.source] = (report.noTerminalBySource[d.source] || 0) + 1;
        }
      }
    }
  }
}

const xhsTotal = report.bySource.xiaohongshu || 0;
report.incompleteXhsPercent = xhsTotal > 0 ? Number(((report.xhsCardOnly / xhsTotal) * 100).toFixed(1)) : 0;

if (TAG_INCOMPLETE && report.taggedIncompleteNow > 0) {
  const tmp = `${DOCS_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(docs, null, 2), 'utf8');
  fs.renameSync(tmp, DOCS_FILE);
}

console.log(JSON.stringify(report, null, 2));
if (showMoreSamples.length > 0) {
  console.log('--- X Show more 样本 ---');
  showMoreSamples.slice(0, 10).forEach((s) => console.log(' ', s));
}
if (englishSamples.length > 0) {
  console.log('--- 未翻译英文文章 ---');
  englishSamples.forEach((s) => console.log(' ', s));
}
if (danglingSamples.length > 0) {
  console.log('--- 悬空标点/疑似截断样本 ---');
  danglingSamples.forEach((s) => console.log(' ', s));
}
