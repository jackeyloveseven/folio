# Folio（拾页）系统架构设计

## 1. 整体分层架构

```text
┌────────────────────────────────────────────────────────────────────┐
│  多端入口（同一套 React Native Universal 代码）                     │
│  • Android App（Expo + 原生 Share Intent 接收小红书/微信/X 分享）   │
│  • PC Web / Desktop（Expo Router Web，宽屏三栏 + Tauri 壳可选）     │
└───────────────────────────────┬────────────────────────────────────┘
                                │ HTTP API（本地已跑通 · :8787）
┌───────────────────────────────▼────────────────────────────────────┐
│  本地/云端内容重构服务（server/ingest-server.mjs · 零依赖 Node 22） │
│  1. Source Extractors（小红书 / X / 微信 / 博客 / arXiv + 文本快录）│
│  2. Image Proxy（/api/image-proxy 自动补 Referer 解决防盗链裂图）   │
│  3. Block Normalizer（正文清洗去噪 → 输出统一 ContentBlock[] AST）  │
└───────────────────────────────┬────────────────────────────────────┘
                                │ 持久化落盘 server/data/documents.json
┌───────────────────────────────▼────────────────────────────────────┐
│  PC 端知识体系提炼层（folio-synthesize Skill / CLI，三期实现）       │
│  • 周期性或按板块触发，读取新增全文 + 你的高亮批注                   │
│  • 增量演化该板块的 KnowledgeSynthesis（演进脉络 + 架构图 + 溯源）   │
│  • 自动同步回手机端与 PC 端连续知识库页面                           │
└────────────────────────────────────────────────────────────────────┘
```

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
   - 当你在 PC 浏览器登录小红书收藏夹或 X Bookmarks 页面时，插件直接复用当前浏览器合法登录态，一键批量导出某专辑下的链接列表（如「RL&Reward」23 篇、「OPD-LIKE」11 篇）发往本地/云端后端，绕开高风控模拟登录。
3. **分平台内容提取器**：
   - **微信公众号（`mp.weixin.qq.com`）**：直接抓取正文 DOM + 批量下载图片至个人对象存储（如 Cloudflare R2）解决防盗链。
   - **普通技术博客**：使用 Mozilla Readability / Firecrawl 提取干净 Markdown 并映射为 `ContentBlock[]`。
   - **arXiv 论文**：优先拉取 `ar5iv` / arXiv HTML 源（结构天然清晰、公式与图表分离），缺失时回退 PDF 结构化解析，按段并行生成中英对照。
   - **小红书 / X**：优先在 PC 插件抓取当前页结构化文本与高清图 URL，手机分享链接则通过本地代理或可控无头抓取器解析并立刻持久化。

---

## 4. 数据存储与双端同步建议

- **个人自用阶段（极简低成本）**：
  - 数据层：SQLite / Cloudflare D1（存 `documents`, `collections`, `notes`, `syntheses`）+ Cloudflare R2（存转存后的配图与生成 SVG）。
  - 客户端缓存：Android 与 Web 均缓存最近阅读与知识体系 JSON，确保弱网/地铁通勤时秒开、零卡顿。
- **对外发布阶段**：
  - 升级为 Supabase / PostgreSQL（带 Row-Level Security 隔离用户私密专辑如 `locked: true` 板块），通过 EAS Build 产出正式 Android APK / AAB 并接入 OTA 更新（`eas update`）。
