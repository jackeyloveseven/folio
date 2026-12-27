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

function buildEntityMap(rawEntityMap) {
  const map = new Map();
  if (Array.isArray(rawEntityMap)) {
    for (const entry of rawEntityMap) {
      if (entry && entry.key != null) {
        map.set(String(entry.key), entry.value || entry);
      }
    }
  } else if (rawEntityMap && typeof rawEntityMap === 'object') {
    for (const [k, v] of Object.entries(rawEntityMap)) {
      map.set(String(k), v?.value || v);
    }
  }
  return map;
}

function buildMediaMap(rawMediaEntities) {
  const map = new Map();
  const list = Array.isArray(rawMediaEntities)
    ? rawMediaEntities
    : rawMediaEntities && typeof rawMediaEntities === 'object'
      ? Object.values(rawMediaEntities)
      : [];
  for (const m of list) {
    const id = m?.media_id ?? m?.id;
    const url = m?.media_info?.original_img_url || m?.url;
    if (id != null && url) {
      map.set(String(id), url);
    }
  }
  return map;
}

function extractXArticleBlocks(article, docId) {
  const rawBlocks = Array.isArray(article?.content?.blocks) ? article.content.blocks : [];
  const entityMap = buildEntityMap(article?.content?.entityMap);
  const mediaMap = buildMediaMap(article?.media_entities);
  const coverUrl = article?.cover_media?.media_info?.original_img_url || '';

  const blocks = [];
  const seenImg = new Set();
  let orderedIdx = 0;
  let seq = 0;

  for (const ab of rawBlocks) {
    const type = String(ab?.type || 'unstyled');
    const txt = String(ab?.text || '').trim();
    if (type !== 'ordered-list-item') orderedIdx = 0;

    if (type === 'atomic') {
      const rangeKey = ab?.entityRanges?.[0]?.key;
      const entity = rangeKey != null ? entityMap.get(String(rangeKey)) : null;
      if (!entity) continue;
      const eType = String(entity.type || '').toUpperCase();
      const data = entity.data || {};
      if (eType === 'MEDIA') {
        for (const item of data.mediaItems || []) {
          const url = mediaMap.get(String(item?.mediaId));
          if (url && !seenImg.has(url)) {
            seenImg.add(url);
            blocks.push({
              id: `${docId}-art-img-${seq++}`,
              type: 'figure',
              imageUrl: url,
              caption: String(item?.caption || '').trim(),
            });
          }
        }
      } else if (eType === 'MARKDOWN') {
        const md = String(data.markdown || '').trim();
        if (!md) continue;
        const fence = md.match(/^```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```$/);
        if (fence) {
          blocks.push({
            id: `${docId}-art-code-${seq++}`,
            type: 'code',
            language: fence[1] || 'text',
            code: fence[2].replace(/\n$/, ''),
          });
        } else {
          blocks.push({
            id: `${docId}-art-md-${seq++}`,
            type: 'paragraph',
            text: md,
          });
        }
      } else if (eType === 'LATEX') {
        const latex = String(data.latex || data.formula || data.text || '').trim();
        if (latex) {
          blocks.push({
            id: `${docId}-art-tex-${seq++}`,
            type: 'formula',
            latex,
            explanation: '',
          });
        }
      }
      continue;
    }

    if (!txt) continue;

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
  }

  if (coverUrl && !seenImg.has(coverUrl)) {
    seenImg.add(coverUrl);
    blocks.unshift({
      id: `${docId}-art-cover`,
      type: 'figure',
      imageUrl: coverUrl,
      caption: article?.title ? `${String(article.title).trim()}（封面图）` : '文章封面',
    });
  }

  return {
    blocks,
    coverImageUrl: coverUrl || [...seenImg][0] || undefined,
    imageCount: seenImg.size,
  };
}

function buildEnrichedXDoc(doc, chain, via) {
  const first = chain[0];
  const last = chain[chain.length - 1];
  const docId = doc.id;
  const articleTweet = chain.find((t) => Array.isArray(t.article?.content?.blocks) && t.article.content.blocks.length > 0);
  const hasArticle = Boolean(articleTweet);

  let blocks = [];
  let coverImageUrl = doc.coverImageUrl;
  let imageCount = 0;
  let fullChars = 0;
  let previewTexts = [];
  let stepCount = 0;

  const seenImg = new Set();

  if (hasArticle) {
    const artRes = extractXArticleBlocks(articleTweet.article, docId);
    blocks = artRes.blocks;
    if (artRes.coverImageUrl) coverImageUrl = artRes.coverImageUrl;
    imageCount = artRes.imageCount;
    for (const b of blocks) {
      if (b.type === 'figure' && b.imageUrl) seenImg.add(b.imageUrl);
      const t = b.text || b.code || b.latex || '';
      if (t) {
        fullChars += t.length;
        if (b.type === 'paragraph' && previewTexts.length < 3) previewTexts.push(t);
        stepCount += 1;
      }
    }
  } else {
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
    }
    if (steps.length === 0) return null;

    stepCount = steps.length;
    previewTexts = steps.slice(0, 3).map((s) => s.text);
    fullChars = steps.map((s) => s.text).join('').length;

    blocks = steps.map((step, i) => ({
      id: `${docId}-t-${i}`,
      type: 'thread_step',
      index: i + 1,
      total: steps.length,
      timestamp: step.timestamp,
      text: step.text,
    }));
  }

  // 补充链上推文附带但未出现在 Article 内的图片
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
  imageCount += photos.length;
  if (!coverImageUrl && photos[0]?.url) coverImageUrl = photos[0].url;

  if (last?.quote?.text) {
    blocks.push({
      id: `${docId}-quote`,
      type: 'quote',
      text: cleanTweetText(last.quote.text),
      attribution: `引用自 ${last.quote.author?.name || ''} (@${last.quote.author?.screen_name || 'author'})`.trim(),
    });
  } else {
    const oldQuote = (doc.blocks || []).find((b) => b.type === 'quote');
    if (oldQuote && !hasArticle) blocks.push(oldQuote);
  }

  const oldCallout = (doc.blocks || []).find((b) => b.type === 'callout');
  if (oldCallout) blocks.push(oldCallout);

  // 保护已有双语翻译：非 X Article 短推文若图片未增加且字数无明显增长，保留原文档
  if (!hasArticle && doc.hasBilingual) {
    const oldImgCount = (doc.blocks || []).reduce(
      (acc, b) => acc + (b.type === 'hero_gallery' ? b.slides?.length || 0 : b.type === 'figure' ? 1 : 0),
      0
    );
    const oldChars = (doc.blocks || [])
      .map((b) => b.text || b.en || b.zh || '')
      .join('').length;
    if (imageCount <= oldImgCount && fullChars < oldChars + 100) {
      return null;
    }
  }

  const articleTitle = String(articleTweet?.article?.title || '').trim();
  const rawFirst = previewTexts[0] || blocks.find((b) => b.text)?.text || doc.title;
  const title = articleTitle || (rawFirst.length > 56 ? `${rawFirst.slice(0, 56)}…` : rawFirst);
  const wordsPerMin = 300;
  const codeCount = blocks.filter((b) => b.type === 'code').length;

  return {
    ...doc,
    title,
    mediaType: hasArticle ? 'essay' : doc.mediaType || 'thread',
    subtitle: `${via} 已补全${hasArticle ? '图文长文' : '完整正文'}（${stepCount} 块，${fullChars} 字${
      imageCount ? `，${imageCount} 图` : ''
    }${codeCount ? `，${codeCount} 代码块` : ''}）${last?.quote?.text ? ' · 含引用推文' : ''}。`,
    author: first.author?.name || doc.author,
    authorHandle: first.author?.screen_name ? `@${first.author.screen_name}` : doc.authorHandle,
    coverImageUrl,
    readingMinutes: Math.max(1, Math.round(fullChars / wordsPerMin)),
    tldr: previewTexts.slice(0, 3).map((s) => s.slice(0, 120)),
    blocks,
    hasBilingual: hasArticle ? false : Boolean(doc.hasBilingual),
    tags: (doc.tags || []).filter((t) => t !== '抓取异常-截断'),
  };
}

async function main() {
  const docs = JSON.parse(fs.readFileSync(DOCS_FILE, 'utf8'));
  const xDocs = docs.filter((d) => d.source === 'x_thread');
  console.log(`开始检查并补全 ${xDocs.length} 条 X 推文（基准 ${BASE_ORIGIN}）...`);

  let enriched = 0;
  let preservedBilingual = 0;
  let flaggedTruncated = 0;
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
        } else {
          preservedBilingual += 1;
        }
        continue;
      }
      // API 未返回时，严禁删除 "Show more" 掩盖截断，改为诚实打标告警
      failed += 1;
      const hasShowMore = (doc.blocks || []).some(
        (b) => typeof b.text === 'string' && /\bShow more\b/i.test(b.text)
      );
      if (hasShowMore) {
        flaggedTruncated += 1;
        const nextTags = [...new Set([...(doc.tags || []), '抓取异常-截断'])];
        console.warn(`[截断告警] API 未返回且存在 Show more：${doc.title.slice(0, 40)} (${doc.originalUrl})`);
        updates.set(doc.id, { ...doc, tags: nextTags });
      }
    }
  };

  await Promise.all([worker(), worker(), worker()]);
  const nextDocs = docs.map((d) => updates.get(d.id) || d);
  atomicWrite(DOCS_FILE, JSON.stringify(nextDocs, null, 2));
  console.log(
    `完成：API 补全 ${enriched} 篇，保留已有双语 ${preservedBilingual} 篇，标记截断异常 ${flaggedTruncated} 篇，API 未返回 ${failed} 篇。`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
