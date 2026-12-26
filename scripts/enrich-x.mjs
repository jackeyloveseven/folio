import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_FILE = path.resolve(__dirname, '..', 'server', 'data', 'documents.json');
const BASE_ORIGIN = process.env.FOLIO_BASE_ORIGIN || 'http://127.0.0.1:8787';

function atomicWrite(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

function cleanTweetText(text = '') {
  return String(text)
    .replace(/https?:\/\/t\.co\/[A-Za-z0-9_]+\s*$/g, '')
    .replace(/\bShow more\s*$/i, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'FolioReader/0.3' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFullTweet(user, statusId) {
  const fx = await fetchJsonWithTimeout(`https://api.fxtwitter.com/${user}/status/${statusId}`);
  if (fx?.tweet?.text || fx?.tweet?.article) return { tweet: fx.tweet, via: 'FxTwitter' };

  const vx = await fetchJsonWithTimeout(`https://api.vxtwitter.com/${user}/status/${statusId}`);
  if (vx?.text) {
    return {
      via: 'VxTwitter',
      tweet: {
        id: statusId,
        text: vx.text,
        created_at: vx.date,
        author: { name: vx.user_name, screen_name: vx.user_screen_name || user },
        media: { photos: (vx.mediaURLs || []).map((url) => ({ url })) },
      },
    };
  }
  return null;
}

async function collectChain(first, user) {
  const chain = [first];
  const seen = new Set([String(first.id || '')]);
  let curr = first;
  for (let i = 0; i < 8; i++) {
    const pid = curr.replying_to_status;
    if (!pid || String(curr.replying_to || '').toLowerCase() !== String(user).toLowerCase()) break;
    if (seen.has(String(pid))) break;
    seen.add(String(pid));
    const parent = await fetchFullTweet(user, pid);
    if (!parent?.tweet?.text) break;
    chain.unshift(parent.tweet);
    curr = parent.tweet;
  }
  return chain;
}

function buildEnrichedXDoc(doc, chain, via) {
  const first = chain[0];
  const last = chain[chain.length - 1];
  const docId = doc.id;
  const steps = [];

  for (const t of chain) {
    const paragraphs = String(t.text || '')
      .split(/\n{2,}/)
      .map(cleanTweetText)
      .filter(Boolean);
    for (const p of paragraphs) {
      steps.push({
        text: p,
        timestamp: t.created_at ? String(t.created_at).slice(0, 16) : 'X 推文段落',
      });
    }
    const articleBlocks = t.article?.content?.blocks;
    if (Array.isArray(articleBlocks) && articleBlocks.length > 0) {
      for (const ab of articleBlocks) {
        const txt = String(ab?.text || '').trim();
        if (txt) {
          steps.push({
            text: txt,
            timestamp: t.article?.title ? `X 长文 · ${String(t.article.title).slice(0, 24)}` : 'X 长文段落',
          });
        }
      }
    }
  }

  if (steps.length === 0) return null;

  const blocks = steps.map((step, i) => ({
    id: `${docId}-t-${i}`,
    type: 'thread_step',
    index: i + 1,
    total: steps.length,
    timestamp: step.timestamp,
    text: step.text,
  }));

  const seenImg = new Set();
  const photos = [];
  for (const t of chain) {
    for (const ph of t.media?.photos || []) {
      if (ph?.url && !seenImg.has(ph.url)) {
        seenImg.add(ph.url);
        photos.push({ url: ph.url, alt: ph.altText || '' });
      }
    }
    for (const v of t.media?.videos || []) {
      if (v?.thumbnail_url && !seenImg.has(v.thumbnail_url)) {
        seenImg.add(v.thumbnail_url);
        photos.push({ url: v.thumbnail_url, alt: '推文视频封面' });
      }
    }
  }
  photos.forEach((ph, i) => {
    blocks.push({
      id: `${docId}-ximg-${i}`,
      type: 'figure',
      imageUrl: ph.url,
      caption: ph.alt || `原推配图 ${i + 1}`,
    });
  });

  if (last?.quote?.text) {
    blocks.push({
      id: `${docId}-quote`,
      type: 'quote',
      text: cleanTweetText(last.quote.text),
      attribution: `引用自 ${last.quote.author?.name || ''} (@${last.quote.author?.screen_name || 'author'})`.trim(),
    });
  } else {
    const oldQuote = (doc.blocks || []).find((b) => b.type === 'quote');
    if (oldQuote) blocks.push(oldQuote);
  }

  const oldCallout = (doc.blocks || []).find((b) => b.type === 'callout');
  if (oldCallout) blocks.push(oldCallout);

  const articleTitle = String(first.article?.title || last.article?.title || '').trim();
  const rawFirst = steps[0].text;
  const title = articleTitle || (rawFirst.length > 56 ? `${rawFirst.slice(0, 56)}…` : rawFirst);
  const fullChars = steps.map((s) => s.text).join('').length;
  const wordsPerMin = 300;

  return {
    ...doc,
    title,
    subtitle: `${via} 已补全完整正文（${steps.length} 段，${fullChars} 字）${
      last?.quote?.text ? ' · 含完整引用推文' : ''
    }。`,
    author: first.author?.name || doc.author,
    authorHandle: first.author?.screen_name ? `@${first.author.screen_name}` : doc.authorHandle,
    coverImageUrl: photos[0]?.url || doc.coverImageUrl,
    readingMinutes: Math.max(1, Math.round(fullChars / wordsPerMin)),
    tldr: steps.slice(0, 3).map((s) => s.text.slice(0, 120)),
    blocks,
    hasBilingual: false,
  };
}

async function main() {
  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const xDocs = docs.filter((d) => d.source === 'x_thread');
  console.log(`开始检查并补全 ${xDocs.length} 条 X 推文（基准 ${BASE_ORIGIN}）...`);

  let enriched = 0;
  let cleanedShowMore = 0;
  let failed = 0;
  const updates = new Map();

  let cursor = 0;
  const worker = async () => {
    while (cursor < xDocs.length) {
      const doc = xDocs[cursor++];
      const m = String(doc.originalUrl || '').match(/(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i);
      if (!m) continue;
      const [, user, statusId] = m;
      const res = await fetchFullTweet(user, statusId);
      if (res?.tweet) {
        const chain = await collectChain(res.tweet, user);
        const nextDoc = buildEnrichedXDoc(doc, chain, res.via);
        if (nextDoc) {
          updates.set(doc.id, nextDoc);
          enriched += 1;
          continue;
        }
      }
      // API 未返回时，至少清理尾部 Show more 截断标记
      failed += 1;
      const cleanedBlocks = (doc.blocks || []).map((b) => {
        if (typeof b.text === 'string' && /\bShow more\b/i.test(b.text)) {
          cleanedShowMore += 1;
          return { ...b, text: b.text.replace(/\s*\bShow more\b/gi, '').trim() };
        }
        return b;
      });
      updates.set(doc.id, { ...doc, blocks: cleanedBlocks });
    }
  };

  await Promise.all([worker(), worker(), worker()]);
  const nextDocs = docs.map((d) => updates.get(d.id) || d);
  atomicWrite(DOCS_FILE, JSON.stringify(nextDocs, null, 2));
  console.log(`完成：API 补全 ${enriched} 篇，清理 Show more 残余 ${cleanedShowMore} 处，API 未返回 ${failed} 篇。`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
