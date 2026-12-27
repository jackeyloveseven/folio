# Folio 作岩居 · 浏览器收录插件（Chrome / Edge）

在**已经登录**的小红书收藏夹、X Bookmarks、微信公众号文章页面里，把当前页的结构化正文与高清原图
直接送进本地零依赖引擎（`server/ingest-server.mjs`），由引擎统一转成 Unified Block AST 并落盘。
这是绕过小红书 / 微信 / X 后台风控最稳的「零风控入口」：插件只复用浏览器里本来就合法的登录态，
不做模拟登录、不需要任何密钥。

## 安装

1. 启动本地引擎：在项目根目录运行 `npm run ingest-server`（默认 `http://127.0.0.1:8787`）。
2. Chrome / Edge 打开 `chrome://extensions`，开启「开发者模式」。
3. 点「加载已解压的扩展程序」，选择本 `extension/` 目录。
4. 点工具栏图标，在弹窗里确认「本地引擎地址」（局域网内也可填 `http://192.168.x.x:8787`，然后保存）。

## 使用

- **收录当前详情页**：小红书笔记详情、公众号文章、X 推文 / Thread、普通技术博客，读取正文与原图 URL 后
  POST `/api/ingest-clip`，引擎会做质量闸门校验、防盗链图片代理、自动归入 7+2 专辑。
- **增量同步新增（以后更新点这个）**：先向 `/api/documents/urls` 拉取已入库去重索引（按 URL、小红书 `noteId`、X `statusId`），自动向下滚动收藏页并跳过已导入条目（连续遇到 12 条已入库即早停）。
- **全量滚动导入本页（无数量上限）**：在小红书收藏/专辑页与 X 收藏/历史页自动滚到底，按每批 10 条流式提交到 `POST /api/ingest-clips`。其中小红书会在当前已登录页面的同源上下文内 `fetch` 每条新笔记的 `window.__INITIAL_STATE__` 拿完整正文与全部高清图（遇视频贴或风控自动降级保留列表卡片标题与封面图），不再经过无登录态的 Node 后端。

## 数据流向

```
已登录页面 DOM / __INITIAL_STATE__  →  content.js（只提取，不上传 Cookie）
        →  background.js（扩展 origin 发请求，规避 https 页面 mixed-content 限制）
        →  POST http://127.0.0.1:8787/api/ingest-clip | /api/ingest
        →  server/data/documents.json（本机，已被 .gitignore 排除）
```

凭据（Cookie）始终留在浏览器里，插件与本地引擎都不会读取或回显它。

## 改版兜底与自检

在真实站点抓取样本验证过（样本归档于 `backups/page-samples/`，已被 `.gitignore` 排除）：

- 小红书页面含 `window.__INITIAL_STATE__` / `noteDetailMap` / `author-wrapper` / `og:image` 与 `/explore/` 收藏链接；
  无登录态时详情页返回"你访问的页面不见了"且 `noteDetailMap` 为空，因此 `content.js` 采用
  「`__INITIAL_STATE__` 优先 → 多组 DOM 选择器兜底 → `og:image` / `xhscdn.com` 图片泛化收集」。
- 微信无登录态样本是「环境异常」验证码页，X 无登录态样本是纯 JS 壳（无 `article` DOM）；
  插件在**已登录浏览器**里运行时 DOM 已渲染，`#js_content` / `[data-testid="tweetText"]` 才会出现。
- 若页面确实没读到正文与图片（登录墙、未打开详情页），`content.js` 会给出 `diagnostic`，
  popup 直接提示并禁用收录，background 在发送前拦截，避免把空内容送进服务端。

零依赖回归自检（模拟 DOM 执行 `content.js`，覆盖小红书 state/DOM 双分支、微信、X、空页面）：

```bash
node extension/selfcheck.mjs
```

当前 25 项断言全部通过（`SELF_CHECK_OK checks=25`）；平台改版后先跑它再调整选择器。
