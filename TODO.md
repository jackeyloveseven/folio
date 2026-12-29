# Folio（作岩居）待办清单（TODO）

> **更新时间**：2026-12-27 · 对应仓库版本 `v0.3.0`（`main`）  
> **数据快照**（`npm run audit-docs` 与非视频复查实测）：共 **494** 篇真实文档（`xiaohongshu: 443` / `x_thread: 49` / `arxiv: 1` / `blog: 1`），无重复 URL；Cloudflare R2 `https://img.jackeylove.me/folio/` 已同步 `feed.json`（494 篇，约 2.35 MB）、`folio/media/`（86 张境外配图镜像，12.5 MB）、`release.json` 与最新 `Folio-Android-v0.3.0.apk`（49.0 MB），桶总用量约 **250.0 MB / 10 GB**。  
> **小红书状态**：`xhsFullBody: 223`（完整正文 + 配图）· `xhsVideoCount: 217`（已归类视频笔记，待转写/协作阅读）· `xhsCardOnly: 3`（仅 0.7%，其中 1 篇原帖不可见、2 篇原帖本身仅标签+1图）；**0 篇正文截断**；`trailingWhitespaceCount: 0`。  
> **X / Twitter 状态**：49 篇中 **0 篇 `Show more` 截断**；复查发现 **1 篇长推（Thread）仅抓到首条（`1/8`）** 待补齐。  
> **结尾质量审查**：`danglingPunctCount: 1`（仅剩 1 篇：`谷歌发现一种叫做"元认知错误"的模型缺陷！` 结尾 `；`；**`Flow-GRPO` 已用零额度精排器修复并升级为 157 块含 30 个公式 + 5 个表格 + 6 张插图**）；`noTerminalPunctCount: 84`（`xhs: 74` / `x: 10`，多为链接/emoji/短句）。  
> **其他**：`englishWithoutBilingual: 6`（含部分需人工确认标题语种的条目）。

---

## 当前真相速览

- **已完成**：小红书非视频全量图文补抓（99.3%，含零 AI 额度 CDP 爬虫 `scripts/xhs-crawl.mjs`）；默认收藏拆分为新专辑 `随想与经验`（`col-reflections`）；X 32 篇 `Show more` 截断补全；**`v0.3.0` 完成品牌更名「作岩居」与兰亭书法「岩」字小米圆角朱砂红全套图标、`Noon Underscore`（`DESIGN.md`）全站视觉重塑、`LaunchSplash` 冷启动动画、独立设置页（`src/app/settings.tsx`）与 3 种信息流布局、介绍网页与 1080p 概念视频重制；升级 R2 为免梯子云端后端（86/86 境外配图镜像 + `release.json` & 最新 APK 直连托管）；修复 GitHub Actions `expo-modules-core` CMake 报错并成功产出新版 APK**。
- **待推进**：X 有 1 篇 `1/8` 线程与上述 2 篇悬空标点样本待复查补齐；小红书 217 篇视频笔记待接入专用解析/转写流；10 篇正文极短但含 2–16 张图的纯图集/PPT 帖需靠 OCR + 图文混排释放信息；知识体系演进脉络尚未用全量真实语料批量生成并同步到 R2。

---

## P0 · 内容完整度与抓取补全

### 1. 小红书非视频笔记补全正文与多图（已完成 ✅，仅剩 3 篇残余）
- **现状与结果**：已通过低频温和批次补抓 + 零 AI 额度 CDP 脚本 `scripts/xhs-crawl.mjs` 完成全部非视频补全；`xhsFullBody: 223`、`xhsVideoCount: 217`、`xhsCardOnly: 3`（0.7%），**0 篇正文截断、0 篇缺图**。
- **残余说明**：
  - [x] 给仅卡片摘要的小红书条目补打 `'仅卡片摘要'` 标签，升级为完整正文后自动移除。
  - [x] 完成全部学习专辑与 `随想与经验`（`col-reflections`）的非视频低频补抓。
  - [ ] 仅剩 3 篇残余：`6b2269a3000000001300433f`（原帖不可见/失效）、`6add9870000000002a0323cf` 与 `6ac6db380000000018029381`（原帖本身仅标签+1图）。
  - [x] **10 篇最高密度纯图集/PPT 帖已零额度解锁**（`scripts/unlock-xhs-ppt.py`）：118/118 张幻灯片压缩为 WebP（14.10 MB，永久托管 R2 `folio/media/`），并用本机 CherryStudio `PP-OCRv6` 提取 **51,305 字**，重构为 `figure` + `callout` 逐页图文混排 AST（含《为什么多模态生成与智能无关？》25 图、《数据合成的下半场》21 图、《一篇文章读懂文生图模型发展路线》16 图、《从 Flow-GRPO 到直接优化》15 图等）。
- **补充 · X 单篇 `1/8` 线程与 1 篇悬空标点待复查**：
  - [ ] `Want more stable RL training and higher...`（`https://x.com/Haojun_Zhao14/status/2133241557436482011`）目前仅抓到首条（`🧵 1/8`），FxTwitter 仅支持向上回溯父链，待用已登录浏览器插件补全向下子回复。
  - [ ] `xiaohongshu`：《谷歌发现一种叫做"元认知错误"的模型缺陷！》末尾停在分号 `；`。
  - [x] `arxiv`：《Flow-GRPO: Training Flow Matching Models》已用 `scripts/zero-quota-fetch.py` 重新精排为 157 块（32,052 字 / 30 公式 / 5 表格 / 6 图），悬空冒号已消除。
- **涉及文件**：`scripts/xhs-crawl.mjs`、`scripts/apply-xhs-batch.mjs`、`scripts/enrich-x.mjs`、`scripts/audit-docs.mjs`
- **验收标准**：`npm run audit-docs` 中 `xhsCardOnly` 维持 ≤3 且该 X 线程补全为完整多条 `thread_step`。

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
  - [x] **境外配图（X `pbs.twimg.com` + 博客）自动镜像到 R2**：`scripts/publish-r2.mjs` 已增量镜像 86/86 张境外配图至 `folio/media/`（12.5 MB，0 失败），免梯子正常加载。
  - [ ] 评估是否按需镜像小红书图片（`--all-images`，当前 1,617 张去重，须先测体积并严守 10 GB 免费额度与 9 GB 硬上限，压缩为 WebP，上传前跑 `rclone size r2:my-public-assets --json` 预检）。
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

- [x] **第一阶段 · 紧凑 X 风格布局与启动/切换动画**：默认排版切为无衬线紧凑节奏（`sans` / `15px` / `1.52`），收敛信息流卡片与阅读器间距；新增轻量 `LaunchSplash` 启动入场动画、`Stack` 平滑右滑过渡与 `Tabs` 淡入淡出切换。
- [x] **第二阶段 · `Noon Underscore` 商业级视觉重塑与独立设置页（`v0.3.0`）**：锁定 `DESIGN.md`（白纸 `#FFFFFF` / 骨色 `#F4F1EA` / 曜石 `#0B0B0D` + 电光蓝标点下划线），新增 `EditorialRules.tsx` 视觉原语、重构 `ArticleCard.tsx` / `index.tsx` / `read/[id].tsx` / Tab 底栏，新增 `src/app/settings.tsx` 支持 3 种信息流布局实时切换（报纸精编 / X 紧凑流 / 纯文速览）与完整外观/同步/更新设置，并隐藏手机端已有云端内容时的“本地引擎未连接”干扰条。
- [ ] **首页与知识库降噪**：优化卡片信息密度（标题、来源徽章、摘要行数、专辑标签层级清晰）；删减多余诊断横幅；增加「隐藏待补全（仅卡片摘要）」与按来源/双语/已读状态的一键筛选。
- [ ] **来源与设置页瘦身**：默认折叠引擎诊断、日志与高级调试参数；把高频操作（R2 热同步、检查 App 更新、平台一键同步）收束成清爽的主操作区。
- [ ] **阅读器与暗色模式精修**：重新调校暖纸 / 羊皮 / 暖炭夜读三套主题的对比度与赤陶强调色克制感；打磨双语对照（手机端上下切换 / PC 端左右分栏）、Reading Dock 手势、字体排版实时预览与 Lightbox 交互手感。
- [ ] **专辑与演进页重设计**：把「知识地图 + 演进脉络 + 文章列表」做成更有呼吸感和结构感的专题页，摆脱后台管理系统表单感。
- **涉及文件**：`src/theme/tokens.ts`、`src/components/feed/ArticleCard.tsx`、`src/components/layout/AdaptiveShell.tsx`、`src/app/(tabs)/index.tsx`、`src/app/(tabs)/library.tsx`、`src/app/(tabs)/sources.tsx`、`src/app/collection/[id].tsx`、`src/app/read/[id].tsx`

---

## P4 · 长期能力与工程发布

- [ ] **Android 系统分享接收（`expo-share-intent`）**：在小红书 / 微信 / X 里点系统「分享 → Folio」静默入库。
- [x] **GitHub Actions 全自动打包并挂载 Release + R2 免梯更新分发**：已配置 `.github/workflows/release-apk.yml`（修复 `expo-modules-core` CMake `WORKLETS_STABLE_API_TARGET` 补丁、仅编译 `arm64-v8a,armeabi-v7a` 真机架构），Run `52116834142` 已成功构建包含「作岩居」名称与新图标的 `v0.3.0` APK，并通过 `npm run publish-release-r2` 同步 `release.json` 与最新版 APK 至 R2 免梯直连。
- [x] **品牌重塑与宣发物料升级**：中文名统一为「作岩居」，生成并合成兰亭书法「岩」字 + 小米超椭圆圆角朱砂红全套图标（`scripts/build-icons.py`），同步重制 `docs/index.html` 与 1080p 24s 介绍视频（`scripts/render-intro-video.py`）。
- [ ] **正式发布签名替换**：后续可将默认签名替换为专用 release keystore（配置在 GitHub Secrets）。
- [ ] **视频内容精读支持（含 NotebookLM / Gemini App 协作流）**：基于 `mediaType: 'video'` / `videoMeta`（已归类 217 篇小红书视频），预留三轨路径：① 本地 `ffmpeg` + `whisper-ctranslate2`（`scripts/xhs-transcribe.mjs`）；② **导出待读视频 URL/清单给 NotebookLM 或 Gemini App 阅读总结，再按固定 JSON/Markdown 模板一键回灌入 `documents.json` 并热更新到 R2**；③ 精选高价值视频本地 `.mp4` 精读。
- [ ] **微信收藏批量导出方案**：确定手机端微信历史收藏链接的低摩擦导入路径（如 WeWe-RSS / 转发到文件传输助手批量提取）。
- [ ] **可复用的质量回归检查**：将 `npm run audit-docs`、R2 大小预检与构建烟测固化到发布检查清单（参见 [INGEST_QUALITY_SOP.md](./docs/INGEST_QUALITY_SOP.md)）。

---

## 相关文档

- [README.md](./README.md) · 项目概览与快速启动
- [DESIGN.md](./DESIGN.md) · `Noon Underscore` 视觉设计系统规范
- [docs/VISION.md](./docs/VISION.md) · 产品思想、设计哲学与模型换代升级蓝图
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) · 架构设计与数据流
- [docs/scraping.md](./docs/scraping.md) · 零 AI 额度抓取与视频转写 SOP
- [docs/INGEST_QUALITY_SOP.md](./docs/INGEST_QUALITY_SOP.md) · 抓取质量审查与自动化补全 SOP
- [docs/ROADMAP.md](./docs/ROADMAP.md) · 历史里程碑记录
