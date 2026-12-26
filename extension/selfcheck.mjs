// 零依赖提取器自检：用模拟 DOM 在 Node 里执行 content.js，验证各平台分支与改版兜底。
// 运行：node extension/selfcheck.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(__dirname, 'content.js'), 'utf8');
const checks = [];

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  checks.push(`PASS: ${msg}`);
}

function makeEl({ innerText = '', innerHTML = '', content = '', attrs = {}, children = {} } = {}) {
  const mergedAttrs = content ? { content, ...attrs } : attrs;
  const e = {
    innerText,
    innerHTML,
    content,
    textContent: innerText,
    attrs: mergedAttrs,
    getAttribute(name) {
      return Object.hasOwn(mergedAttrs, name) ? mergedAttrs[name] : null;
    },
    querySelectorAll(sel) {
      if (children[sel]) return [...children[sel]];
      return sel.split(',').flatMap((part) => children[part.trim()] || []);
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  };
  return e;
}

function makeDoc(map, title = '') {
  return {
    title,
    body: makeEl({ innerText: '正文兜底文本', innerHTML: '<p>正文兜底文本</p>' }),
    querySelectorAll(sel) {
      if (map[sel]) return [...map[sel]];
      return sel.split(',').flatMap((part) => map[part.trim()] || []);
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  };
}

function run({ hostname, href, pathname = '/', doc, state = {}, title = '' }) {
  const listeners = [];
  const context = {
    window: { __INITIAL_STATE__: state },
    document: doc,
    location: { hostname, href, pathname },
    chrome: { runtime: { onMessage: { addListener: (fn) => listeners.push(fn) } } },
    URL,
    console,
  };
  vm.createContext(context);
  vm.runInContext(code, context, { filename: 'content.js' });
  let reply;
  listeners[0]({ type: 'folio:extract' }, {}, (r) => {
    reply = r;
  });
  if (!reply?.clip) throw new Error(`提取失败：${reply?.error || '无响应'}`);
  return reply.clip;
}

// 1. 小红书：新版 __INITIAL_STATE__ 分支
{
  const note = {
    title: 'GRPO 训练排障笔记',
    desc: '组内优势全零时先把奖励契约和采样分组拆开检查，再动算法。'.repeat(2),
    user: { nickname: '实验笔记作者' },
    imageList: [
      { urlDefault: 'https://sns-webpic-qc.xhscdn.com/a.jpg', infoList: [] },
      { urlPre: 'https://sns-webpic-qc.xhscdn.com/b.jpg' },
    ],
  };
  const clip = run({
    hostname: 'www.xiaohongshu.com',
    href: 'https://www.xiaohongshu.com/explore/6af938bb000000002a00c01a',
    pathname: '/explore/6af938bb000000002a00c01a',
    doc: makeDoc({
      'a[href*="/explore/"]': [
        makeEl({ attrs: { href: '/explore/aaaa1111bbbb2222?xsec_token=tok123&xsec_source=pc_collect' } }),
      ],
    }),
    state: { note: { noteDetailMap: { '6af938bb000000002a00c01a': { note } } } },
  });
  assert(clip.platform === 'xiaohongshu', '小红书平台识别');
  assert(clip.title === 'GRPO 训练排障笔记', '小红书 state.title');
  assert(clip.text.includes('组内优势全零'), '小红书 state.desc 正文');
  assert(clip.author === '实验笔记作者', '小红书 state.user.nickname');
  assert(clip.images.length === 2, '小红书 state.imageList 图片 URL');
  assert(
    clip.links.some((u) => u.includes('/explore/aaaa1111bbbb2222') && u.includes('xsec_token=tok123')),
    '小红书收藏夹链接保留 xsec_token'
  );
  assert(clip.suggestedCollectionId === '', '普通小红书详情页不强行覆盖专辑');

  const boardClip = run({
    hostname: 'www.xiaohongshu.com',
    href: 'https://www.xiaohongshu.com/user/profile/6024a671000000000100732d?tab=fav&subTab=board',
    doc: makeDoc({
      '[class*="board"] [class*="title"]': [makeEl({ innerText: '小想法新工具' })],
      'a[href*="/explore/"]': [makeEl({ attrs: { href: '/user/profile/6024a671000000000100732d/6600112233445566778899aa?xsec_token=xyz' } })],
    }),
  });
  assert(boardClip.suggestedCollectionId === 'col-ideas-tools', '小红书专辑名自动映射 col-ideas-tools');
  assert(
    boardClip.links.some((u) => u.includes('/explore/6600112233445566778899aa') && u.includes('xsec_token=xyz')),
    '小红书 /user/profile/<uid>/<noteId> 链接自动归一化'
  );
  assert(clip.diagnostic === '', '小红书有内容时无诊断警告');
}

// 2. 小红书：state 被登录墙清空后，DOM 兜底分支
{
  const clip = run({
    hostname: 'www.xiaohongshu.com',
    href: 'https://www.xiaohongshu.com/explore/6af938bb000000002a00c01a',
    pathname: '/explore/6af938bb000000002a00c01a',
    doc: makeDoc(
      {
        '#detail-title': [makeEl({ innerText: 'DOM 标题兜底' })],
        '#detail-desc': [makeEl({ innerText: 'DOM 正文兜底：这里是一段足够长的小红书笔记描述文本。' })],
        '.author-wrapper .username': [makeEl({ innerText: 'DOM 作者' })],
        'img[src*="xhscdn.com"], img[data-src*="xhscdn.com"]': [
          makeEl({ attrs: { src: 'https://sns-webpic-qc.xhscdn.com/c.jpg' } }),
        ],
        'meta[property="og:image"]': [makeEl({ content: 'https://sns-webpic-qc.xhscdn.com/d.jpg' })],
      },
      'DOM 标题兜底 - 小红书'
    ),
    state: { note: { noteDetailMap: {} } },
  });
  assert(clip.title === 'DOM 标题兜底', '小红书 DOM #detail-title 兜底');
  assert(clip.text.includes('DOM 正文兜底'), '小红书 DOM #detail-desc 兜底');
  assert(clip.author === 'DOM 作者', '小红书 DOM 作者兜底');
  assert(clip.images.length === 2, '小红书 DOM 图片兜底（xhscdn + og:image）');
}

// 3. 微信公众号：#js_content 正文 + 图片代理素材
{
  const clip = run({
    hostname: 'mp.weixin.qq.com',
    href: 'https://mp.weixin.qq.com/s/abc123',
    doc: makeDoc(
      {
        '#js_content, .rich_media_content, #img-content, article': [
          makeEl({
            innerText: '这是一篇公众号长文的正文第一段，讲清楚奖励模型与后训练范式的关系。',
            innerHTML: '<p>正文第一段</p><img data-src="https://mmbiz.qpic.cn/1.jpg" />',
          }),
        ],
        '#activity-name': [makeEl({ innerText: '后训练范式演进' })],
        '#js_name': [makeEl({ innerText: '深度信号' })],
        '#js_content img, .rich_media_content img, article img': [
          makeEl({ attrs: { 'data-src': 'https://mmbiz.qpic.cn/1.jpg' } }),
        ],
        'meta[property="og:description"]': [makeEl({ content: '公众号摘要' })],
      },
      '后训练范式演进'
    ),
  });
  assert(clip.platform === 'wechat', '微信平台识别');
  assert(clip.title === '后训练范式演进', '微信 #activity-name 标题');
  assert(clip.author === '深度信号', '微信 #js_name 作者');
  assert(clip.text.includes('公众号长文'), '微信 #js_content 正文');
  assert(clip.html.includes('<p>'), '微信正文 HTML 供服务端结构化解析');
  assert(clip.images.some((u) => u.includes('qpic.cn')), '微信 data-src 防盗链图片');
}

// 4. X：已登录页面渲染后的 article / tweetText 结构
{
  const tweet = makeEl({
    children: {
      '[data-testid="tweetText"]': [makeEl({ innerText: 'Flow-GRPO turns the ODE into an equivalent SDE for online RL.' })],
      '[data-testid="User-Name"]': [makeEl({ innerText: 'Lee Robinson\n@leerob' })],
      'img[src*="pbs.twimg.com/media"]': [makeEl({ attrs: { src: 'https://pbs.twimg.com/media/abc.jpg' } })],
    },
  });
  const clip = run({
    hostname: 'x.com',
    href: 'https://x.com/i/bookmarks',
    doc: makeDoc({
      article: [tweet],
      'a[href*="/status/"]': [makeEl({ attrs: { href: '/leerob/status/1925228375976890529/photo/2' } })],
      'img[src*="pbs.twimg.com/media"]': [
        makeEl({ attrs: { src: 'https://pbs.twimg.com/media/abc.jpg' } }),
      ],
    }),
  });
  assert(clip.platform === 'x_thread', 'X 平台识别');
  assert(clip.text.includes('Flow-GRPO'), 'X tweetText 正文');
  assert(clip.author === 'Lee Robinson', 'X User-Name 作者');
  assert(
    clip.url === 'https://x.com/leerob/status/1925228375976890529',
    'X 推文链接剥离 /photo/2 归一化'
  );
  assert(clip.images.some((u) => u.includes('pbs.twimg.com')), 'X 原图');
  assert(clip.links.length === 1, 'X Bookmarks 批量链接');
  assert(Array.isArray(clip.items) && clip.items.length === 1 && clip.items[0].authorHandle === '@leerob', 'X Bookmarks 已渲染帖子批量结构化提取');
}

// 5. 空页面（登录墙 / 未打开详情页）应给出可操作诊断
{
  const clip = run({
    hostname: 'www.xiaohongshu.com',
    href: 'https://www.xiaohongshu.com/explore',
    doc: makeDoc({}),
  });
  assert(clip.text === '' && clip.images.length === 0, '空页面正文与图片为空');
  assert(clip.diagnostic.includes('已登录'), '空页面给出登录/详情页诊断');
}

checks.forEach((line) => console.log(line));
console.log(`SELF_CHECK_OK checks=${checks.length}`);
