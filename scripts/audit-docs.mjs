import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_FILE = path.resolve(__dirname, '..', 'server', 'data', 'documents.json');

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
  englishWithoutBilingual: 0,
  hasBilingual: 0,
  xhsFullBody: 0,
  xhsCardOnly: 0,
  duplicateUrls: 0,
};

const seenUrls = new Set();
const showMoreSamples = [];
const englishSamples = [];

for (const d of docs) {
  report.bySource[d.source] = (report.bySource[d.source] || 0) + 1;
  if (seenUrls.has(d.originalUrl)) report.duplicateUrls += 1;
  seenUrls.add(d.originalUrl);

  const fullText = (d.blocks || []).map((b) => b.text || b.en || b.zh || '').join('\n').trim();
  const imgCount = (d.blocks || []).reduce(
    (acc, b) => acc + (b.type === 'hero_gallery' ? b.slides?.length || 0 : b.type === 'figure' ? 1 : 0),
    0
  );

  if (d.hasBilingual) report.hasBilingual += 1;

  if (d.source === 'x_thread') {
    if (/\bShow more\b/i.test(fullText)) {
      report.xShowMoreCount += 1;
      showMoreSamples.push(`${d.title.slice(0, 30)} (${d.originalUrl})`);
    }
    if (/^(Article|X 收藏推文)$/i.test(String(d.title || '').trim())) {
      report.xDegenerateTitleCount += 1;
    }
  }

  if (d.source === 'xiaohongshu') {
    if (fullText.length <= (d.title || '').length + 15 && imgCount <= 1) {
      report.xhsCardOnly += 1;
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
