# Folio（拾页）待办清单（TODO）

> **更新时间**：2026-12-27 · 对应仓库版本 `v0.2.1`（`main`）  
> **数据快照**（`npm run audit-docs` 实测）：共 **494** 篇真实文档（`xiaohongshu: 443` / `x_thread: 49` / `arxiv: 1` / `blog: 1`），无重复 URL；Cloudflare R2 `https://img.jackeylove.me/folio/feed.json` 已同步（约 1.34 MB，桶用量 186.9 MB / 10 GB）。  
> **分布**：`必备概念` 232 · `小想法新工具` 88 · `RL & Reward` 44 · `绘图` 42 · `前端` 31 · `OPD-LIKE` 22 · `可解释性` 22 · `美好地` 4 · `eat` 4 · `面经` 3 · `ai开发` 2。

---

## 当前真相速览

- **已修复**：X（Twitter）32 篇 `Show more` 截断与 2 篇 `Article` 退化标题已全部补全（`xShowMoreCount: 0`、`xDegenerateTitleCount: 0`）；英文文章中英双语对照已从 1 篇提升至 9 篇。
- **未修复**：**小红书截断 / 卡片化问题尚未修复**。443 篇小红书里目前只有 `OPD-LIKE` 的 **9 篇**有完整正文 + 多图，其余 **434 篇**仍是列表页「封面图 + 标题 + 作者」快照；且它们是在 `123b1f3` 加标签前入库的，目前还没回填 `'仅卡片摘要'` 标签。
- **其他核心短板**：阅读器还停留在「顶部多图画廊 + 底部文字墙」而非真正的图文混排；知识体系演进脉络目前是 6 个预置静态示范（未基于 494 篇真实语料生成、未同步到 R2）；整体 UI/UX 质感粗糙，需要系统性重构。

---

## P0 · 内容完整度与抓取补全

### 1. 小红书 434 篇「仅卡片摘要」笔记补全正文与多图
- **现状与根因**：快速连点详情弹窗会触发小红书风控验证码（`BOT_CHECK_DETECTED`），因此前期全量收录采用了低风险的列表页滚动快照方案，仅拿到 1 张缩略图 + 标题 + 作者；`OPD-LIKE` 中的 10 篇笔记里已有 9 篇拿到完整正文 + 图集，视频笔记（`.xgplayer video` MSE 流）仍仅封面。
- **待办**：
  - [ ] 写一个回填脚本或扩展逻辑：先给现有 434 篇 `fullText <= title + 15 && imgCount <= 1` 的小红书条目补打 `'仅卡片摘要'` 标签（对齐 `123b1f3` 的 `ingestClip` 新规则）。
  - [ ] 按专辑做**低频温和批次补全**（走已登录浏览器 / `extension/content.js` 同源抓取，遇到验证码立即暂停交给人工处理，绝不绕过）：优先补齐高价值学习专辑（`RL & Reward` / `可解释性` / `必备概念` / `小想法新工具` / `绘图` / `前端` / `ai开发` / `面经`）。
  - [ ] 笔记升级为完整正文 + 1–9 张高清原图后，自动移除 `'仅卡片摘要'` 标签。
- **涉及文件**：`extension/content.js`、`server/ingest-server.mjs`、`scripts/audit-docs.mjs`
- **验收标准**：`npm run audit-docs` 中 `xhsCardOnly` 从 `434` 显著下降（视频笔记单独归类或标记为视频封面）；抽查各专辑笔记能看到完整正文与多图。

### 2. 剩余 3 篇英文长文双语翻译 + 分批断点续传
- **现状与根因**：`translateDocumentToBilingual` 目前只在一整篇全部翻译完后才落盘，遇长文调用 `codearts/deepseek-v4.1-flash-1017` 超时（>45s）会整篇失败回滚；`clinepass/cline-pass/deepseek-v4.1-flash` 在 Magpie 网关当前为关闭状态（HTTP 404）。
- **待办**：
  - [ ] 给 `server/ingest-server.mjs` 的 `translateDocumentToBilingual` 加上**每批（batch=2）增量落盘/断点续传**与单批重试退避机制。
  - [ ] 补齐最后 3 篇未翻译英文文章的双语对照（`bilingual` block）：
    - `x_thread`: `22580: From GPT2 to Kimi3, Explained`
    - `x_thread`: `Critical thinking when agents do the work`
    - `blog`: `Reward Hacking in Reinforcement Learning`
  - [ ] 重新运行 `npm run publish-r2` 同步到云端 `feed.json`。
- **涉及文件**：`server/ingest-server.mjs`、`scripts/translate-bilingual.mjs`
- **验收标准**：`npm run audit-docs` 中 `englishWithoutBilingual === 0`；翻译长文中途中断后重跑可从上次完成批次继续。

### 3. X（Twitter）外链深挖与引用推文联动抓取
- **现状与根因**：目前 49 篇 X 推文的正文和 `Show more` 已补全，但 `documents.json` 中尚未出现结构化的外链卡片/关联文章落库（arXiv、GitHub、技术博客等外链仍停留在文本或原始帖子里）。
- **待办**：
  - [ ] 在 `scripts/enrich-x.mjs` 或 `server/ingest-server.mjs` 的 `fetchXThread` / `ingestClip` 中提取推文与 Quote Tweet 里的 arXiv / GitHub / 博客 URL。
  - [ ] 提供可选「自动顺藤摸瓜入库」或「待展开外链列表」，避免把无关营销短链混入知识库。
- **涉及文件**：`server/ingest-server.mjs`、`scripts/enrich-x.mjs`、`extension/content.js`
- **验收标准**：含高质量外链的 X 收藏在详情页可见结构化外链卡片，并支持一键抓取正文归入同一专辑。

### 4. 移动端防盗链图片治理
- **现状与根因**：Android APK 脱离本机 `localhost:8787` 独立读 R2 `feed.json` 时，直连 `xhscdn.com` / `qpic.cn` 可能因 `Referer` 防盗链裂图；本地 `/api/image-proxy` 在 `publish-r2.mjs` 发布时会被还原成原始 URL。另外 `img.jackeylove.me/folio/feed.json` 响应头目前无 CORS（原生 APK 不受影响，但 Web 端跨域拉取需在 Cloudflare 配 CORS 规则）。
- **待办**：
  - [ ] 评估并实现按需图片转存 R2（严格守住 10 GB 免费额度与 9 GB 硬上限，压缩为 WebP，上传前跑 `rclone size r2:my-public-assets --json` 预检）。
  - [ ] 在 Cloudflare 控制台为 `img.jackeylove.me/folio/*` 配置只读 CORS（若需支持纯 Web 端直连 R2）。
- **涉及文件**：`scripts/publish-r2.mjs`、`src/components/blocks/BlockRenderer.tsx`、`src/services/ingestClient.ts`
- **验收标准**：断连本地服务后，手机 APK 离线/公网打开含小红书/公众号图片的文章无大面积裂图。

---

## P1 · 阅读器图文混排与内容呈现体验

### 1. 真正的图文混排展示（替换「顶图画廊 + 底文字墙」）
- **现状**：小红书等干货帖目前是顶部 `hero_gallery` 堆叠全部图片 + 下方纯文字段落，且 `documents.json` 中还没有任何一条 OCR 文本与对应图片成对绑定（`xhsWithOcr: 0`）。
- **待办**：
  - [ ] 扩展内容块结构（`src/domain/types.ts`），支持「单图 + 紧随的 OCR 识别文字 / 人工要点 / 图注」成对交替渲染（`image_section` 或扩展 `figure` + `caption`/`ocrText`）。
  - [ ] 升级 `POST /api/ocr-images`：按每张图独立返回 OCR 结构化结果并直接插到对应图片下方，而不是整篇拼成一整块文字。
  - [ ] 阅读器 `BlockRenderer.tsx` 按语义交错展示正文段落、配图、OCR 展开区与译文块；支持点击图片直接进入高清缩放 Lightbox。
- **涉及文件**：`src/domain/types.ts`、`src/components/blocks/BlockRenderer.tsx`、`src/app/read/[id].tsx`、`server/ingest-server.mjs`
- **验收标准**：多图干货小红书帖子打开后呈「图文穿插」杂志阅读感，每张图下方可折叠/展开其 OCR 文本与批注。

### 2. 「仅卡片摘要」可视化标识与一键补全入口
- **待办**：
  - [ ] 在信息流卡片 `ArticleCard.tsx` 和阅读器顶部为带 `'仅卡片摘要'` 标签的条目显示低干扰角标（例如「待补全」）。
  - [ ] 阅读器内提供「在浏览器打开原文 / 一键重新抓取补全」快捷动作，完成后自动刷新并摘除角标。
- **涉及文件**：`src/components/feed/ArticleCard.tsx`、`src/app/read/[id].tsx`

### 3. 公式渲染与代码块高亮
- **待办**：
  - [ ] 为 arXiv / 技术博客引入轻量 LaTeX 数学公式渲染（避免裸露 `$\mathcal{L}_{GRPO}$` 源码）。
  - [ ] 为代码块增加语法高亮、行号与一键复制按钮。
- **涉及文件**：`src/components/blocks/BlockRenderer.tsx`、`src/domain/types.ts`

---

## P2 · 知识体系持续构建与演进脉络真实化

### 1. 基于 494 篇真实语料跑全量增量提炼
- **现状**：`src/data/collections.ts` 中仅有 6 个预置静态 `syntheses` 示范（`col-rl-reward`、`col-opd`、`col-interp`、`col-concepts`、`col-ideas-tools`、`col-frontend`），另外 5 个专辑（`col-drawing`、`col-ai-dev`、`col-interview`、`col-eat`、`col-nice-places`）为空；且现有演进脉络尚未用刚收录的真实文档 + OCR + 用户高亮重新生成。
- **待办**：
  - [ ] 打通批量/单专辑真实 `POST /api/synthesize`，按「问题 → 改法 → 收益 → 新瓶颈」四段式生成可溯源的连续演进文档，为全部核心学习专辑产出真实 v1 基线。
  - [ ] 支持新增文档 / 新增高亮批注后提示「有 N 篇新素材未合入脉络」，一键增量演进出 v2、v3。
- **涉及文件**：`server/ingest-server.mjs`、`src/app/collection/[id].tsx`、`src/data/collections.ts`
- **验收标准**：全部 9 个学习专辑均有基于真实入库文章生成的演进脉络，每条结论都能跳回原文具体段落。

### 2. R2 云端热更新同步 `syntheses` 与 `notes`
- **现状**：`scripts/publish-r2.mjs` 目前只导出并上传 `documents`，不包含演进脉络 `syntheses`（含版本历史）与个人高亮批注 `notes`（`publishR2HasSyntheses: false`、`publishR2HasNotes: false`）。
- **待办**：
  - [ ] 扩展 `feed.json`（或拆分为 `feed.json` + `syntheses.json` + `notes.json` 按需拉取，避免单文件膨胀）。
  - [ ] 前端 `AppContext.tsx` 拉取并离线缓存云端 `syntheses` 与版本历史，注意合并策略避免覆盖手机端新建的本地笔记。
- **涉及文件**：`scripts/publish-r2.mjs`、`src/services/ingestClient.ts`、`src/store/AppContext.tsx`

### 3. 动态演进脉络可视化（替代静态预置 SVG）
- **待办**：
  - [ ] 将 `PaperFigures.tsx` 中的静态硬编码示例图升级为数据驱动的动态演进时间轴 / 关系图（或轻量 Mermaid/SVG 渲染），节点可点击跳转到对应原文或里程碑卡片。
- **涉及文件**：`src/components/illustrations/PaperFigures.tsx`、`src/app/collection/[id].tsx`

---

## P3 · UI / UX 视觉质感重塑（去「粗制滥造」感）

> **用户反馈重点**：当前 App 整体观感偏粗糙，缺乏精致出版物 / 杂志级设计感。后续可结合设计稿或参考 App（Readwise Reader / Substack / Claude）逐页精修。

- [ ] **统一设计 Token 与排版节奏**：收敛 `src/theme/tokens.ts` 中的字阶、行高、留白、圆角与阴影体系；统一封面图宽高比（避免拉伸/裁切生硬）；补齐图片加载骨架屏与裂图优雅占位。
- [ ] **首页与知识库降噪**：优化卡片信息密度（标题、来源徽章、摘要行数、专辑标签层级清晰）；删减多余诊断横幅；增加「隐藏待补全（仅卡片摘要）」与按来源/双语/已读状态的一键筛选。
- [ ] **来源与设置页瘦身**：默认折叠引擎诊断、日志与高级调试参数；把高频操作（R2 热同步、检查 App 更新、平台一键同步）收束成清爽的主操作区。
- [ ] **阅读器与暗色模式精修**：重新调校暖纸 / 羊皮 / 暖炭夜读三套主题的对比度与赤陶强调色克制感；打磨双语对照（手机端上下切换 / PC 端左右分栏）、Reading Dock 手势、字体排版实时预览与 Lightbox 交互手感。
- [ ] **专辑与演进页重设计**：把「知识地图 + 演进脉络 + 文章列表」做成更有呼吸感和结构感的专题页，摆脱后台管理系统表单感。
- **涉及文件**：`src/theme/tokens.ts`、`src/components/feed/ArticleCard.tsx`、`src/components/layout/AdaptiveShell.tsx`、`src/app/(tabs)/index.tsx`、`src/app/(tabs)/library.tsx`、`src/app/(tabs)/sources.tsx`、`src/app/collection/[id].tsx`、`src/app/read/[id].tsx`

---

## P4 · 长期能力与工程发布

- [ ] **Android 系统分享接收（`expo-share-intent`）**：在小红书 / 微信 / X 里点系统「分享 → Folio」静默入库。
- [ ] **正式发布签名与 CI 自动构建**：用专用 release keystore 替换当前的 `debug.keystore`；配置 GitHub Actions 或 EAS Build 自动打包并挂载 Release（解决本机 Windows 260 字符路径 workaround 依赖）。
- [ ] **视频内容精读支持**：基于 `mediaType: 'video'` / `videoMeta`，支持 B站 / YouTube / 小红书视频导入，自动提取字幕/转写 + 关键帧截图，按章节重排为图文精读版与时间戳回看。
- [ ] **微信收藏批量导出方案**：确定手机端微信历史收藏链接的低摩擦导入路径（如 WeWe-RSS / 转发到文件传输助手批量提取）。
- [ ] **可复用的质量回归检查**：将 `npm run audit-docs`、R2 大小预检与构建烟测固化到发布检查清单（参见 [INGEST_QUALITY_SOP.md](./docs/INGEST_QUALITY_SOP.md)）。

---

## 相关文档

- [README.md](./README.md) · 项目概览与快速启动
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) · 架构设计与数据流
- [docs/INGEST_QUALITY_SOP.md](./docs/INGEST_QUALITY_SOP.md) · 抓取质量审查与自动化补全 SOP
- [docs/ROADMAP.md](./docs/ROADMAP.md) · 历史里程碑记录
