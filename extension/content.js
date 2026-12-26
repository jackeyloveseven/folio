(() => {
  if (window.__folioClipExtractorLoaded) return;
  window.__folioClipExtractorLoaded = true;

  const abs = (u) => {
    try { return new URL(u, location.href).href; } catch { return ''; }
  };
  const meta = (key) =>
    document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content?.trim() || '';
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];
  const imgSrc = (el) =>
    el?.getAttribute?.('data-src') || el?.getAttribute?.('src') || el?.getAttribute?.('content') || '';

  const queryText = (selectors) => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const t = el?.innerText?.trim() || el?.textContent?.trim() || el?.content?.trim();
      if (t) return t;
    }
    return '';
  };

  const collectImgs = (selectors) =>
    uniq(selectors.flatMap((sel) => [...document.querySelectorAll(sel)]).map(imgSrc))
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 9);

  const collectLinks = (selector, pattern) =>
    uniq(
      [...document.querySelectorAll(selector)]
        .map((a) => abs(a.getAttribute('href')))
        .filter((u) => pattern.test(u))
    );

  function extractXhsNoteId(url = '') {
    const s = String(url);
    const m = s.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/i);
    if (m?.[1]) return m[1];
    // 小红书个人主页或专辑内的笔记链接常为 /user/profile/<uid>/<noteId> 或 /board/<boardId>/<noteId>
    const pm = s.match(/\/(?:user\/profile|board)\/[0-9a-f]+\/([0-9a-f]{16,32})/i);
    return pm?.[1] || '';
  }

  function normalizeXhsNoteUrl(rawUrl = '') {
    const noteId = extractXhsNoteId(rawUrl);
    if (!noteId) return rawUrl;
    try {
      const u = new URL(rawUrl, location.href);
      return `https://www.xiaohongshu.com/explore/${noteId}${u.search || ''}`;
    } catch {
      return `https://www.xiaohongshu.com/explore/${noteId}`;
    }
  }

  function extractXStatusId(url = '') {
    const m = String(url).match(/(?:x\.com|twitter\.com)\/[^/]+\/status\/(\d+)/i);
    return m?.[1] || '';
  }

  function normalizeXStatusUrl(rawUrl = '') {
    const m = String(rawUrl).match(/((?:https?:\/\/)?(?:x\.com|twitter\.com)\/[^/?#]+\/status\/\d+)/i);
    if (!m?.[1]) return rawUrl;
    return m[1].startsWith('http') ? m[1] : `https://${m[1]}`;
  }

  function inferCollectionIdFromBoardName(raw = '') {
    const t = String(raw || '').toLowerCase();
    if (!t) return '';
    if (t.includes('必备概念')) return 'col-concepts';
    if (t.includes('rl') || t.includes('reward')) return 'col-rl-reward';
    if (t.includes('opd')) return 'col-opd';
    if (t.includes('可解释性')) return 'col-interp';
    if (t.includes('小想法') || t.includes('新工具')) return 'col-ideas-tools';
    if (t.includes('绘图')) return 'col-drawing';
    if (t.includes('前端')) return 'col-frontend';
    if (t.includes('ai开发') || t.includes('ai 开发')) return 'col-ai-dev';
    if (t.includes('面经')) return 'col-interview';
    if (t.includes('eat')) return 'col-eat';
    if (t.includes('美好地')) return 'col-nice-places';
    return '';
  }

  function parseXhsNoteObj(note) {
    if (!note) return null;
    return {
      title: note.title || String(note.desc || '').split('\n')[0] || '',
      text: note.desc || '',
      author: note.user?.nickname || '',
      images: uniq(
        (note.imageList || []).map(
          (img) =>
            img.urlDefault ||
            img.urlPre ||
            img.url ||
            (Array.isArray(img.infoList) ? img.infoList.find((i) => i.url)?.url : '')
        )
      ),
    };
  }

  function xhsFromState() {
    try {
      const state = window.__INITIAL_STATE__;
      const map = state?.note?.noteDetailMap || {};
      const id = extractXhsNoteId(location.href) || Object.keys(map)[0];
      return parseXhsNoteObj(map[id]?.note);
    } catch {
      return null;
    }
  }

  function extractXhs() {
    const state = xhsFromState();
    const boardHeading = queryText([
      '[class*="board"] [class*="title"]',
      '[class*="board-detail"] h1',
      '[class*="album"] [class*="name"]',
    ]);
    const suggestedCollectionId = inferCollectionIdFromBoardName(boardHeading || document.title);
    const images = uniq([
      ...(state?.images || []),
      ...collectImgs([
        '.swiper-slide img, .media-container img, .note-slider-img, #detail-desc img',
        'img[src*="xhscdn.com"], img[data-src*="xhscdn.com"]',
        'meta[property="og:image"]',
      ]),
    ]).slice(0, 9);
    const stateLinks = [];
    try {
      const winState = window.__INITIAL_STATE__;
      const buckets = [
        ...(Array.isArray(winState?.user?.collectNotes) ? winState.user.collectNotes : []),
        ...(Array.isArray(winState?.user?.notes) ? winState.user.notes.flat() : []),
      ];
      buckets.forEach((item) => {
        const card = item?.noteCard || item;
        const nid = card?.noteId || card?.id || item?.id;
        const tok = card?.xsecToken || item?.xsecToken;
        if (nid) {
          stateLinks.push(
            `https://www.xiaohongshu.com/explore/${nid}${
              tok ? `?xsec_token=${encodeURIComponent(tok)}&xsec_source=pc_collect` : ''
            }`
          );
        }
      });
    } catch {
      // 忽略 state 解析异常
    }
    const links = uniq([
      ...stateLinks,
      ...collectLinks(
        'section.note-item a[href], [class*="note-item"] a[href], a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/user/profile/"], a[href*="/board/"]',
        /xiaohongshu\.com\/(?:explore|discovery\/item|user\/profile\/[0-9a-f]+|board\/[0-9a-f]+)\/[0-9a-f]{16,32}/i
      ).map(normalizeXhsNoteUrl),
    ]);
    return {
      platform: 'xiaohongshu',
      url: location.href,
      title:
        state?.title ||
        queryText(['#detail-title', '.title', '[class*="title"]', 'meta[property="og:title"]']).replace(/\s*-\s*小红书$/, '') ||
        meta('og:title').replace(/\s*-\s*小红书$/, ''),
      subtitle: meta('og:description') || '',
      author:
        state?.author ||
        queryText(['.author-wrapper .username', '.info .name', '[class*="author"] [class*="name"]']) ||
        '小红书作者',
      authorHandle: '小红书收藏',
      text:
        state?.text ||
        queryText(['#detail-desc', '.desc', '.note-text', '[class*="desc"]', '[class*="note-text"]']) ||
        meta('og:description'),
      html: '',
      images,
      links,
      suggestedCollectionId,
    };
  }

  function extractWechat() {
    const content = document.querySelector(
      '#js_content, .rich_media_content, #img-content, article'
    );
    return {
      platform: 'wechat',
      url: location.href,
      title:
        queryText(['#activity-name', '.rich_media_title', 'h1']) ||
        meta('og:title') ||
        document.title,
      subtitle: meta('og:description'),
      author:
        queryText(['#js_name', '.rich_media_meta_nickname', '[class*="account"]']) ||
        '微信公众号',
      authorHandle: '微信公众号',
      text: content?.innerText || '',
      html: (content?.innerHTML || '').slice(0, 120000),
      images: collectImgs([
        '#js_content img, .rich_media_content img, article img',
        'meta[property="og:image"]',
      ]),
      links: [],
    };
  }

  function collectXArticles() {
    // 兼容新版 /i/history（[role="listitem"] 虚拟列表）与传统推文流（article）
    const listItems = [...document.querySelectorAll('[role="listitem"]')];
    const containers = listItems.length > 0 ? listItems : [...document.querySelectorAll('article')];

    const tweets = containers
      .map((item) => {
        const quotedEl = item.querySelector('article article');
        const mainScope = item.querySelector('article') || item;
        const isInsideQuoted = (el) => Boolean(quotedEl && quotedEl !== mainScope && quotedEl.contains(el));

        let text = [...mainScope.querySelectorAll('[data-testid="tweetText"]')]
          .filter((n) => !isInsideQuoted(n))
          .map((n) => n.innerText)
          .join('\n')
          .trim();
        if (!text) {
          text = [...mainScope.querySelectorAll('[lang], div[dir="auto"]')]
            .filter((n) => !isInsideQuoted(n))
            .map((n) => n.innerText?.trim())
            .filter((s) => s && s.length > 1)
            .join('\n')
            .trim();
        }

        const userRaw =
          [...mainScope.querySelectorAll('[data-testid="User-Name"]')]
            .find((n) => !isInsideQuoted(n))
            ?.innerText || '';
        const author = userRaw.split('\n')[0] || '';
        const handleMatch = (userRaw || mainScope.innerText || '').match(/@[A-Za-z0-9_]+/);

        const statusLinkEl =
          [...item.querySelectorAll('a[href*="/status/"]')]
            .filter((lnk) => !isInsideQuoted(lnk))
            .find((lnk) => /\/status\/\d+(?:\?|#|$)/.test(lnk.getAttribute('href') || '')) ||
          [...item.querySelectorAll('a[href*="/status/"]')].find((lnk) => !isInsideQuoted(lnk));
        const statusHref = statusLinkEl?.getAttribute?.('href');
        const permalink = statusHref ? normalizeXStatusUrl(abs(statusHref)) : '';

        const imgs = uniq(
          [
            ...item.querySelectorAll(
              'img[src*="pbs.twimg.com/media"], img[src*="pbs.twimg.com/card_img"], img[src*="pbs.twimg.com/amplify_video_thumb"]'
            ),
          ]
            .filter((img) => !isInsideQuoted(img))
            .map(imgSrc)
            .filter((u) => /^https?:\/\//i.test(u))
        );

        let quote;
        if (quotedEl && quotedEl !== mainScope) {
          const qText = (quotedEl.innerText || '').trim();
          const qHandle = qText.match(/@[A-Za-z0-9_]+/)?.[0] || '';
          if (qText) quote = { author: qHandle || '引用作者', text: qText.slice(0, 1200) };
        }

        const externalLinks = uniq(
          [...item.querySelectorAll('a[href^="https://t.co/"], a[href^="http://t.co/"]')]
            .filter((a) => !isInsideQuoted(a))
            .map((a) => {
              const href = a.getAttribute('href');
              const label = (a.innerText || '').replace(/\s+/g, ' ').trim();
              return label ? `${href} (${label.slice(0, 80)})` : href;
            })
        ).slice(0, 5);

        return {
          el: item,
          statusId: extractXStatusId(permalink),
          text,
          author,
          handle: handleMatch?.[0] || '',
          permalink,
          images: imgs,
          quote,
          externalLinks,
        };
      })
      .filter((t) => t.text || t.images.length > 0);
    return tweets;
  }

  function extractX() {
    const tweets = collectXArticles();
    const links = uniq(
      collectLinks(
        'a[href*="/status/"]',
        /(?:x\.com|twitter\.com)\/[^/]+\/status\/\d+/
      ).map(normalizeXStatusUrl)
    );
    const items = tweets.map((t, idx) => {
      const title = (t.text || '').split('\n')[0]?.slice(0, 56) || document.title;
      const truncated = /\bShow more\b/i.test(t.text || '') || /^Article$/i.test(title.trim());
      return {
        url: t.permalink || links[idx] || location.href,
        platform: 'x_thread',
        title,
        subtitle: '已从 X 已登录页面直接收录推文与配图。',
        author: t.author || t.handle || 'X 作者',
        authorHandle: t.handle || 'X 书签',
        text: t.text || '（配图推文）',
        images: t.images,
        quote: t.quote,
        externalLinks: t.externalLinks,
        truncated,
      };
    });
    return {
      platform: 'x_thread',
      url: links[0] || location.href,
      title: tweets[0]?.text?.split('\n')[0]?.slice(0, 56) || document.title,
      subtitle: '已从 X 登录态页面提取推文正文。',
      author: tweets[0]?.author || '',
      authorHandle: tweets[0]?.handle || 'X 书签',
      text: tweets.map((t) => t.text).filter(Boolean).join('\n\n'),
      html: '',
      images: collectImgs([
        'article img[src*="pbs.twimg.com/media"]',
        'img[src*="pbs.twimg.com/media"]',
      ]),
      links,
      items,
    };
  }

  function extractGeneric() {
    const body = document.querySelector('article, main, #content, .post-content') || document.body;
    return {
      platform: 'blog',
      url: location.href,
      title: meta('og:title') || document.title,
      subtitle: meta('og:description'),
      author: meta('author') || meta('og:site_name') || location.hostname,
      authorHandle: location.hostname,
      text: (body.innerText || '').slice(0, 60000),
      html: (body.innerHTML || '').slice(0, 120000),
      images: uniq([...body.querySelectorAll('img')].map(imgSrc)).slice(0, 9),
      links: [],
    };
  }

  function extractCurrentPage() {
    const host = location.hostname;
    const clip = host.includes('xiaohongshu.com')
      ? extractXhs()
      : host.includes('mp.weixin.qq.com')
      ? extractWechat()
      : /(^|\.)(x\.com|twitter\.com)$/.test(host)
      ? extractX()
      : extractGeneric();
    return {
      ...clip,
      diagnostic:
        !clip.text && clip.images.length === 0
          ? '当前页面未读取到正文或图片：请确认已登录并打开内容详情页（小红书笔记 / 公众号文章 / X 推文）'
          : '',
    };
  }

  // ===== 本质抓取：浏览器同源滚动采集 + 逐篇同源 fetch 全文 + 分批流式入库 =====
  const syncState = {
    running: false,
    aborted: false,
    mode: 'incremental',
    stage: 'idle',
    scanned: 0,
    skipped: 0,
    hydrated: 0,
    imported: 0,
    failed: 0,
    message: '',
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function collectVisibleXhsCards() {
    const cards = [];
    const anchors = [
      ...document.querySelectorAll(
        'section.note-item a[href], [class*="note-item"] a[href], a.cover[href], a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/user/profile/"], a[href*="/board/"]'
      ),
    ];
    for (const a of anchors) {
      const rawUrl = abs(a.getAttribute('href'));
      const noteId = extractXhsNoteId(rawUrl);
      if (!noteId) continue;
      const url = normalizeXhsNoteUrl(rawUrl);
      const container = a.closest?.('section, [class*="note-item"], li, div') || a.parentElement;
      const titleEl = container?.querySelector?.('.title, [class*="title"] span, [class*="title"]');
      const authorEl = container?.querySelector?.('.name, [class*="author"] span, [class*="nickname"]');
      const imgEl = container?.querySelector?.('img');
      const title = titleEl?.innerText?.trim() || a.innerText?.trim() || '';
      const author = authorEl?.innerText?.trim() || '小红书作者';
      const coverImage = imgSrc(imgEl);
      cards.push({ el: container || a, noteId, url, title, author, coverImage });
    }
    return cards;
  }

  function scrollListDown(lastEl) {
    try {
      if (lastEl && typeof lastEl.scrollIntoView === 'function') {
        lastEl.scrollIntoView({ behavior: 'auto', block: 'end' });
      }
    } catch {
      // 忽略
    }
    try {
      let cur = lastEl?.parentElement;
      while (cur && cur !== document.body) {
        const style = typeof getComputedStyle === 'function' ? getComputedStyle(cur) : null;
        const oy = style?.overflowY || '';
        if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && cur.scrollHeight > cur.clientHeight + 20) {
          cur.scrollTop += Math.max(700, Math.round(cur.clientHeight * 0.9));
          break;
        }
        cur = cur.parentElement;
      }
    } catch {
      // 忽略
    }
    const delta = Math.max(700, Math.round((window.innerHeight || 800) * 0.9));
    if (typeof window.scrollBy === 'function') {
      window.scrollBy(0, delta);
    }
    if (document.scrollingElement) {
      document.scrollingElement.scrollTop += delta;
    }
  }

  // 直接在当前已登录的 xiaohongshu.com 同源上下文里 fetch 笔记页 HTML，
  // 解析 window.__INITIAL_STATE__ 拿完整正文与全部高清配图，不再经过无登录态的 Node 后端。
  async function hydrateXhsCard(card) {
    const fallback = {
      url: card.url,
      platform: 'xiaohongshu',
      title: card.title || `小红书笔记 ${card.noteId.slice(-6)}`,
      subtitle: '已从已登录小红书收藏页直接收录。',
      author: card.author || '小红书作者',
      authorHandle: '小红书收藏',
      text: card.title || '小红书图文收藏',
      images: card.coverImage ? [card.coverImage] : [],
    };
    try {
      const res = await fetch(card.url, { credentials: 'include' });
      if (!res.ok) return fallback;
      const html = await res.text();
      const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
      if (stateMatch?.[1]) {
        const cleaned = stateMatch[1].trim().replace(/;\s*$/, '').replace(/:\s*undefined/g, ':null');
        const state = JSON.parse(cleaned);
        const noteMap = state?.note?.noteDetailMap || {};
        const note = noteMap[card.noteId]?.note || noteMap[Object.keys(noteMap)[0]]?.note;
        const parsed = parseXhsNoteObj(note);
        if (parsed && (parsed.text || parsed.images.length > 0)) {
          return {
            url: card.url,
            platform: 'xiaohongshu',
            title: parsed.title || fallback.title,
            subtitle: (parsed.text || '').slice(0, 120) || fallback.subtitle,
            author: parsed.author || fallback.author,
            authorHandle: '小红书收藏',
            text: parsed.text || parsed.title || fallback.text,
            images: uniq([...parsed.images, ...(card.coverImage ? [card.coverImage] : [])]).slice(0, 9),
          };
        }
      }
      const ogImg = (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || [])[1];
      const ogTitle = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1];
      if (ogImg || ogTitle) {
        return {
          ...fallback,
          title: (ogTitle || fallback.title).replace(/\s*-\s*小红书$/, ''),
          images: uniq([ogImg, ...fallback.images]).slice(0, 9),
        };
      }
    } catch {
      // 遇风控或网络波动时直接降级使用列表卡片已抓到的标题与封面图
    }
    return fallback;
  }

  async function flushClipsBatch(clips, collectionId) {
    if (!clips || clips.length === 0) return { added: 0, failed: 0 };
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'folio:ingestBatchClips', clips, collectionId },
        (res) => {
          if (!res || res.error) {
            resolve({ added: 0, failed: clips.length });
          } else {
            resolve({
              added: (res.documents || []).length,
              failed: (res.errors || []).length,
            });
          }
        }
      );
    });
  }

  async function runSync({ mode = 'incremental', collectionId, existingUrls = [], existingXhsIds = [], existingXIds = [] }) {
    if (syncState.running) return;
    const host = location.hostname;
    const isXhs = host.includes('xiaohongshu.com');
    const isX = /(^|\.)(x\.com|twitter\.com)$/.test(host);
    if (!isXhs && !isX) {
      Object.assign(syncState, {
        running: false,
        stage: 'error',
        message: '自动滚动同步目前支持小红书收藏/专辑页与 X 收藏/历史页；普通网页请点「收录当前页」。',
      });
      return;
    }

    const urlSet = new Set(existingUrls);
    const xhsSet = new Set(existingXhsIds);
    const xSet = new Set(existingXIds);
    const maxItems = 300;

    Object.assign(syncState, {
      running: true,
      aborted: false,
      mode,
      stage: 'scrolling',
      scanned: 0,
      skipped: 0,
      hydrated: 0,
      imported: 0,
      failed: 0,
      message: '正在滚动采集本页收藏…',
    });

    const seenKeys = new Set();
    const pendingXhs = [];
    const pendingClips = [];
    let consecutiveExisting = 0;
    let idleScrolls = 0;
    let lastCount = 0;

    const flushIfReady = async (force = false) => {
      if (pendingClips.length === 0) return;
      if (!force && pendingClips.length < 10) return;
      const batch = pendingClips.splice(0, 10);
      const res = await flushClipsBatch(batch, collectionId);
      syncState.imported += res.added;
      syncState.failed += res.failed;
    };

    try {
      for (let step = 0; step < 120; step++) {
        if (syncState.aborted || syncState.scanned >= maxItems) break;
        let lastEl = null;

        if (isXhs) {
          const cards = collectVisibleXhsCards();
          if (cards.length > 0) lastEl = cards[cards.length - 1].el;
          for (const c of cards) {
            if (seenKeys.has(c.noteId)) continue;
            seenKeys.add(c.noteId);
            syncState.scanned += 1;
            const alreadyIn = xhsSet.has(c.noteId) || urlSet.has(c.url);
            if (alreadyIn) {
              syncState.skipped += 1;
              consecutiveExisting += 1;
            } else {
              consecutiveExisting = 0;
              pendingXhs.push(c);
            }
          }
        } else if (isX) {
          const tweets = collectXArticles();
          if (tweets.length > 0) lastEl = tweets[tweets.length - 1].el;
          for (const t of tweets) {
            const key = t.statusId || t.permalink || t.text.slice(0, 48);
            if (!key || seenKeys.has(key)) continue;
            seenKeys.add(key);
            syncState.scanned += 1;
            const alreadyIn = (t.statusId && xSet.has(t.statusId)) || (t.permalink && urlSet.has(t.permalink));
            if (alreadyIn) {
              syncState.skipped += 1;
              consecutiveExisting += 1;
            } else {
              consecutiveExisting = 0;
              const tTitle = (t.text || '').split('\n')[0]?.slice(0, 56) || 'X 收藏推文';
              pendingClips.push({
                url: t.permalink || location.href,
                platform: 'x_thread',
                title: tTitle,
                subtitle: '已从 X 已登录页面滚动同步。',
                author: t.author || t.handle || 'X 作者',
                authorHandle: t.handle || 'X 书签',
                text: t.text || '（配图推文）',
                images: t.images,
                quote: t.quote,
                externalLinks: t.externalLinks,
                truncated: /\bShow more\b/i.test(t.text || '') || /^Article$/i.test(tTitle.trim()),
              });
            }
          }
          await flushIfReady(false);
        }

        if (mode === 'incremental' && consecutiveExisting >= 12) {
          syncState.message = '已追平至上次同步位置，提前结束扫描';
          break;
        }

        if (seenKeys.size === lastCount) {
          idleScrolls += 1;
          if (idleScrolls >= 6) break;
        } else {
          idleScrolls = 0;
          lastCount = seenKeys.size;
        }

        scrollListDown(lastEl);
        await sleep(1150);
      }

      if (isXhs && pendingXhs.length > 0 && !syncState.aborted) {
        syncState.stage = 'hydrating';
        syncState.message = `正在同源读取 ${pendingXhs.length} 篇新笔记全文与高清图…`;
        for (const card of pendingXhs) {
          if (syncState.aborted) break;
          const clip = await hydrateXhsCard(card);
          syncState.hydrated += 1;
          pendingClips.push(clip);
          await flushIfReady(false);
          await sleep(280);
        }
      }

      while (pendingClips.length > 0 && !syncState.aborted) {
        syncState.stage = 'uploading';
        await flushIfReady(true);
      }

      syncState.stage = syncState.aborted ? 'stopped' : 'done';
      syncState.message = syncState.aborted
        ? `已手动停止：共新入库 ${syncState.imported} 篇`
        : `同步完成：扫描 ${syncState.scanned} · 跳过已有 ${syncState.skipped} · 新入库 ${syncState.imported} 篇`;
    } catch (err) {
      syncState.stage = 'error';
      syncState.message = err instanceof Error ? err.message : '同步过程异常';
    } finally {
      syncState.running = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'folio:extract') {
      try {
        sendResponse({ clip: extractCurrentPage() });
      } catch (err) {
        sendResponse({ error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }
    if (msg?.type === 'folio:startSync') {
      if (!syncState.running) {
        runSync(msg);
      }
      sendResponse({ state: { ...syncState } });
      return true;
    }
    if (msg?.type === 'folio:stopSync') {
      syncState.aborted = true;
      sendResponse({ state: { ...syncState } });
      return true;
    }
    if (msg?.type === 'folio:syncStatus') {
      sendResponse({ state: { ...syncState } });
      return true;
    }
  });
})();
