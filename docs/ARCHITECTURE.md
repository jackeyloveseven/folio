# Folio（作岩居）系统架构设计

## 1. 整体分层架构

```text
┌────────────────────────────────────────────────────────────────────┐
│  多端入口（同一套 React Native Universal 代码）                     │
│  • Android 原生 APK（Expo SDK 58 CNG 独立发行版，支持离线上手）     │
│  • PC 电脑端（内置同源静态托管 + Edge/Chrome --app 无边框原生窗）   │
└───────────────────────────────┬────────────────────────────────────┘
                                │ 同源 / HTTP API（本地已跑通 · :8787）
┌───────────────────────────────▼────────────────────────────────────┐
│  一体化本地引擎（server/ingest-server.mjs · 零依赖 Node 22）        │
│  1. Desktop Static Host（同源托管 dist/ SPA 前端，单进程启动）      │
│  2. Source Extractors（小红书 / X / 微信 / 博客 / arXiv / PDF / MCP）│
│  3. Image Proxy（/api/image-proxy 自动补 Referer 解决防盗链裂图）   │
│  4. Block Normalizer（正文清洗去噪 → 输出统一 ContentBlock[] AST）  │
└───────────────────────────────┬────────────────────────────────────┘
                                │ 持久化落盘 server/data/documents.json
┌───────────────────────────────▼────────────────────────────────────┐
│  PC 端知识体系提炼层（folio-synthesize Skill / CLI，三期实现）       │
│  • 周期性或按板块触发，读取新增全文 + 你的高亮批注                   │
│  • 增量演化该板块的 KnowledgeSynthesis（演进脉络 + 架构图 + 溯源）   │
│  • 自动同步回手机端与 PC 端连续知识库页面                           │
└────────────────────────────────────────────────────────────────────┘
```

### 1.1 前端三层渐进披露交互架构（Substack × X × Claude）

**伴读问答链路（已落地）**：阅读器选中段落 → `POST /api/ask`（`server/ingest-server.mjs`）→ OpenAI 兼容
`chat/completions`（默认本机 Magpie 网关，可由 `FOLIO_AI_BASE_URL` / `FOLIO_AI_MODEL` / `FOLIO_AI_KEY` 覆盖）。
服务端从 `/models` 拉取真实候选并在内存中缓存上次成功模型，应对上游限流；密钥不写日志、不回显。

**知识体系提炼链路（已落地）**：板块页「增量提炼」→ `POST /api/synthesize`（收录全文清单 + 个人批注 + 上一版版本号）
→ 同一 AI 通道产出严格 JSON（核心心智模型 / 演进 pillars / 踩坑 / 开放问题），服务端做字段清洗、`citedDocIds` 合法性过滤、
版本号递增与截断 JSON 修补，前端合并沿用原有矢量架构图，失败时显示可操作错误。
每次成功提炼按板块持久化到 `server/data/syntheses.local.json`（最多 12 版），`GET /api/synthesis-history` 供板块页版本历史浮层做增量对比。

**静态导出链路（已落地）**：`POST /api/export` 接收板块当前 Synthesis、收录全文清单，结合服务端版本历史生成单文件 HTML
（内联 CSS、HTML 转义、溯源链接）写入 `exports/`，`GET /api/export-file?name=` 做白名单校验后提供预览。

为避免阅读界面退化为“按钮与卡片平铺的后台工具”，全部 11 个核心视图严格遵循三层披露原则：
- **L1 静态阅读面**：极简报头、统一下划线视角分段（`精选/待读/已消化`、`演进脉络/收录全文`、`平台与导入/引擎与日志`）、手机端无框社论流与单框分组设置表；正文首屏仅留报眉、标题、折叠式 30 秒速览与正文。
- **L2 上下文浮层**：滚动超过主标题后顶栏浮现短标题；移动端悬浮底部 **Reading Dock**（下滑淡隐、上滑回弹）；轻点段落弹出高亮/批注/问 Claude 胶囊条；段落内联批注默认收敛为单行折叠微标；从「高亮与笔记」回跳原文透传 `blockId` 自动滚至对应块并点亮暖赤陶定位标线。
- **L3 专注工作台抽屉**：跨端自适应 `DraggableSheet`（移动端阻尼跟手底抽屉 ↔ 桌面端居中精致浮窗），承载真实滚动定位的章节目录（TOC）、所见即所得排版预览、来源筛选、分平台连接向导与批量导入；桌面端阅读器采用严格三栏归属（左精简导航 | 中专属顶栏阅读区 | 右贯通 Claude 伴读栏），支持 `t`/`a`/`c`/`Esc` 快捷键。

---

## 2. 统一内容块协议（Unified Block AST）

所有平台链接在入库后必须剥离原始 HTML/CSS 噪点，转化为 `src/domain/types.ts` 中定义的标准 `ContentBlock[]`：

| Block 类型 | 典型适用来源 | 渲染与交互行为 |
|---|---|---|
| `hero_gallery` | 小红书多图笔记 | 原生多图切换画廊 + 页码胶囊 + 全屏 Lightbox 查看 |
| `thread_step` | X (Twitter) Thread | 将 1/N 多推无缝拼接为连续长文，保留节点时间戳与中英切换 |
| `paragraph` / `heading` | 全平台 | 暖纸舒适行距，支持轻点高亮、批注与伴读追问 |
| `bilingual` | 英文博客 / 推文 / arXiv | 移动端逐段中英交错，PC 宽屏支持 50/50 左右分栏对照 |
| `figure` | 全平台配图 / 科研图表 | 本地转存图或响应主题色的 SVG 矢量图，支持点击放大 |
| `code` | 技术博客 / X | 暖色等宽代码块 + 语言标识 + 一键复制 |
| `formula` | arXiv 论文 | 独立公式卡片 + 通俗机制说明 |
| `key_table` | 公众号长文 / 论文 | 自适应横滑对比表 |
| `quote` / `callout` | 全平台 | 编辑部精选引言与实操检查清单 |

**二期视频内容预留**：`KnowledgeDocument.mediaType` 已预留 `'video'` 与 `videoMeta: { durationSeconds, chapters }`，后续接入 B站 / YouTube / 小红书视频时，可直接新增 `video_chapter` 块（关键帧截图 + 精修讲稿 + 时间戳跳转），复用同一套阅读器与高亮批注系统。

---

## 3. 多平台采集现实策略（稳定优先、避免风控）

由于小红书、X、微信对后台自动爬取均存在登录态或反爬限制，生产环境采用**「零风控三入口」**策略：

1. **Android 系统分享面板（主入口）**：
   - 使用 `expo-share-intent` 注册 Android `ACTION_SEND`。
   - 刷小红书 / 微信 / X 时点「分享 → Folio」，仅传原链接给后端队列，异步抓取并转存配图。
2. **PC 浏览器轻量插件（存量批量同步入口）**：
   - 已落地于 `extension/`（Chrome/Edge MV3）：在已登录的小红书收藏夹、X Bookmarks 与公众号文章页，`content.js` 读取 DOM 与 `window.__INITIAL_STATE__`，`background.js` 以扩展 origin 发往本地引擎 `/api/ingest-clip`（结构化正文 + 原图 URL）或 `/api/ingest`（本页链接批量），绕开高风控模拟登录，也规避 https 页面的 mixed-content 限制。
   - 引擎侧入库前有统一质量闸门（`assertUsableExtraction`）：验证码页 / 登录墙 / 空正文一律拒绝落盘并回报可操作提示；抓取通道按 FxTwitter → VxTwitter（X）、微信 Cookie 直抓 → Jina Reader（微信）、小红书 `__INITIAL_STATE__` → Jina Reader（小红书）、网页直抓 → MCP/Firecrawl → Jina Reader（博客）依次回退。
  3. **分平台内容提取器**：
   - **微信公众号（`mp.weixin.qq.com`）**：直接抓取正文 DOM + 批量下载图片至个人对象存储（如 Cloudflare R2）解决防盗链。
   - **普通技术博客**：使用 Mozilla Readability / Firecrawl 提取干净 Markdown 并映射为 `ContentBlock[]`。
   - **arXiv 论文**：优先拉取 `ar5iv` / arXiv HTML 源（结构天然清晰、公式与图表分离），缺失时回退 PDF 结构化解析，按段并行生成中英对照。
     - **小红书 / X**：优先在 PC 插件抓取当前页结构化文本与高清图 URL，手机分享链接则通过本地代理或可控无头抓取器解析并立刻持久化。

**图片代理缓存（已落地）**：`/api/image-proxy` 成功响应按 URL 的 SHA-256 前缀落盘 `server/data/image-cache/`，
命中优先、幂等不覆盖、200MB 预算内只增不删；上游超时/防盗链失效时已缓存配图仍可读，`X-Folio-Cache` 标注命中状态。

**批量导入并发（已落地）**：`/api/ingest` 用限 3 的并发池执行各平台抓取（去重、单次上限 20），
部分失败逐条回报 `errors` 而不影响成功条目；前端 120s 超时，响应附 `elapsedMs` 便于观测。

**MCP 桥接链路（已实测）**：`tryFetchViaMcpBridge` 接收 `{ url, formats:['markdown'] }`，解析
`markdown` / `data.markdown` / `content` 后交给 `markdownToBlocks`；配置由 `/api/sources/config` 落盘
`sources.local.json`，`preferMcpForWeb` 与「直抓块数不足」两条触发路径均已用 mock 端点验证。

`ingestFromRawText` 在无传入链接时以文档 id 生成唯一 `originalUrl`，避免 `upsertDoc` 按原链接去重导致多篇快录互相覆盖；
`/api/ingest-text` 与 `/api/ingest-pdf` 的在线链路（含 PDF 文本流提取）均已实测入库。

**Reader 兜底（已实测）**：`tryFetchViaJinaReader` 的端点由 `FOLIO_JINA_BASE_URL` 配置、可选 `FOLIO_JINA_KEY` 鉴权，
失败原因记录在 `getReaderStatus()` 并经 `/api/health` 与抓取错误提示暴露，避免公网 Reader 401/限流时静默降级；
成功路径由 mock 端点验证 `parseJinaReaderText` → `markdownToBlocks` → 质量闸门放行。

---

## 4. 数据存储与双端同步建议

**当前已落地**：正文存 `server/data/documents.json`，来源凭据存 `sources.local.json`，
阅读状态（高亮批注 + 每篇进度/状态）存 `app-state.local.json`，AI 模型缓存存 `ai-model.local.json`；
四者均位于 `server/data/` 且被 `.gitignore` 排除。前端 `GET/POST /api/state` 实现启动恢复与防抖回写。

导入明细另存 `ingest-logs.local.json`（最多 30 条），`GET/POST /api/logs` 让「引擎与日志」页刷新后仍可回看收录、同步与提炼记录。

**写盘可靠性**：所有 JSON 数据仓经 `atomicWriteFile`（写 `.tmp-<pid>` 后 `renameSync` 覆盖）落盘，防止进程中断留下半截文件；
`upsertDoc` / `appendIngestLog` 的读-改-写均为单进程内同步连续操作，并发池不会互相覆盖。已用并发请求实测无丢失、无临时残留。

- **个人自用阶段（已落地极简零费用云同步）**：
  - 数据层：本地引擎 `documents.json` 为主仓，运行 `npm run publish-r2`（或 `POST /api/publish-r2`）将脱敏 `feed.json` 推送到个人 **Cloudflare R2**（`https://img.jackeylove.me/folio/feed.json`，10GB 免费额度预检 + 零出站费）。
  - 客户端热更新与离线缓存：Android 与 Web 启动时优先读取 `AsyncStorage` 缓存实现秒开；本地引擎 `:8787` 离线时自动从 R2 Feed 热更新拉取最新全文与配图，彻底告别每次新增内容都重编 APK。
- **对外发布阶段**：
  - 升级为 Supabase / PostgreSQL（带 Row-Level Security 隔离用户私密专辑如 `locked: true` 板块），通过 EAS Build 产出正式 Android APK / AAB 并接入 OTA 更新（`eas update`）。
