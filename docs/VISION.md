# Folio（作岩居）产品思想、设计哲学与模型换代升级蓝图

> **定位**：个人跨平台知识精读与演化 App（小红书 / X 书签 / 微信公众号 / arXiv PDF / 技术博客 / 视频笔记）。  
> **维护目的**：把用户的核心产品思想、审美取向、采集原则与架构解耦边界完整沉淀下来，方便未来更强模型接手时直接对齐方向、做高质量换代升级，而不是重新猜需求或把 App 做回“小说阅读器”。

---

## 1. 视觉与排版哲学（紧凑、克制、高信息密度）

- **拒绝“小说阅读器”式大留白**：默认排版与列表间距对标 **X（Twitter）** 等高信息密度信息流——字号克制、行距紧凑、卡片纵向内边距收敛、一屏能看到更多有效标题与摘要，减少无意义的滚动成本。
- **默认无衬线，保留可切换性**：
  - 默认 `fontStyle: 'sans'`、`fontSize: 15`、`lineHeightScale: 1.52`，配合暖纸 / 羊皮 / 暖炭三套主题，保持现代信息流的利落感。
  - 用户仍可在阅读器排版面板中切回衬线字体与更大行距，满足长论文沉浸精读场景。
- **信息层级清晰**：
  - 来源语义色点、作者、时间、时长/状态徽章弱化为低对比度微行。
  - 对「视频笔记」「仅封面卡片」等未完整精读内容给出诚实、低干扰的状态提示，绝不伪装成已完整抓取。
- **后续精修方向**（供未来更强模型接手）：
  - 统一 `src/theme/tokens.ts` 中的字阶、留白、圆角与骨架屏体系；
  - 持续去掉“后台管理系统感”和“粗制滥造感”，向 Readwise Reader / X / Substack 的精致细节靠拢；
  - 引入真正的「图文混排」（每张图紧跟 OCR 文本与批注），而不是“顶部画廊堆图 + 底部纯文字墙”。

---

## 2. 动效与手感原则

- **冷启动有仪式感但不拖沓**：通过轻量 `LaunchSplash`（纯 React Native `Animated` + `useNativeDriver`，总时长 ~700ms）提供品牌入场与柔和淡出，退场即解除点击拦截并在完成后卸载，零额外原生依赖。
- **页面与 Tab 切换流畅跟手**：
  - Stack 跳转采用 `slide_from_right`（220ms + 启用手势返回）。
  - 底部 Tab 切换采用 `fade` 淡入淡出过渡，消除生硬瞬切。
- **克制的微交互**：卡片轻触缩放（`SpringPressable`）、触觉反馈（`haptics`）、轻量展开/折叠动效；避免花哨炫技干扰阅读注意力。

---

## 3. 零 AI 额度采集原则

- **日常抓取不消耗大模型额度**：
  - **小红书**：通过本地无依赖 CDP 脚本 `scripts/xhs-crawl.mjs` 复用已登录专用 Edge Profile（`server/data/edge-profile`），直接读取页面 `window.__INITIAL_STATE__.note.noteDetailMap` 获取完整正文、全部原图、视频时长与流地址、作者与标签，按 4.2–6.0s 随机低频顺序推进。
  - **X / Twitter**：通过 `extension/` 浏览器插件 + `scripts/enrich-x.mjs` 补全长推、`Show more`、配图、代码块与引用推文。
  - **风控红线**：遇到验证码、HTTP 461 或登录重定向立即暂停交由人工处理，**绝不绕过反爬或伪造请求**。
- **把 AI 预算留给高价值认知加工**：大模型额度优先投入**中英双语对照翻译、纯图集/PPT 帖子 OCR 精读、视频转写结构化、跨文章演进脉络提炼**。

---

## 4. 视频笔记与外部 AI 协作接口（NotebookLM / Gemini App）

小红书等平台存在大量高价值视频笔记（目前库内 217 篇已单独归类为 `mediaType: 'video'`），未来支持三轨并行，并预留**外部 AI 协作标准接口**：

1. **本地零额度转写**：安装 `ffmpeg` + `whisper-ctranslate2` 后跑 `scripts/xhs-transcribe.mjs`，批量转写并回写 `videoMeta.transcriptStatus = 'ready'`。
2. **外部 AI 协作读视频（NotebookLM / Gemini App）**：
   - 将待读视频笔记的链接 / 元信息导出为标准清单（例如 Markdown / JSON 队列）。
   - 用户将链接或下载好的 `.mp4` 交给 **NotebookLM** 或 **Gemini App**（利用其原生音视频理解与网页端任务额度）生成结构化总结、关键时间点与要点。
   - 通过约定的固定 JSON / Markdown 模板一键回灌入 `server/data/documents.json`（更新正文 `blocks`、摘要 `tldr` 与 `transcriptStatus: 'ready'`），再经 `npm run publish-r2` 热同步到手机端。
3. **少量精选原生精读**：极少数高价值视频可直接用本地 `.mp4` 配合多模态工具抽帧 + 转写深度消化。

> **协作边界**：不自动化操控第三方消费级网页端刷额度；采用“导出队列 → 用户在 NotebookLM / Gemini App 处理 → 标准模板一键回灌”的干净人机协作流。

---

## 5. 图文混排与知识体系演进脉络

- **解决纯图集 / PPT 帖**：小红书有不少帖子正文极短或只有标签，真正干货写在 2–16 张配图里。后续需把内容块升级为「单图 + 紧随的 OCR 文本 / 人工批注」成对渲染，真正做到杂志级图文穿插阅读。
- **持续演化的知识体系**：
  - 按专辑把零散收藏组织为可持续更新的演进脉络（四段式：**问题 → 改法 → 收益 → 新瓶颈**）。
  - 每一条脉络结论都应能溯源跳回原文具体段落。
  - 新增收藏或高亮后，提示有新素材未合入，支持增量演进出 v2、v3。

---

## 6. 热更新与面向更强模型的解耦架构

- **数据与 App 本体分离**：
  - 日常内容更新（新抓文章、双语翻译、OCR、视频总结、演进脉络）走 **Cloudflare R2 (`https://img.jackeylove.me/folio/feed.json`)** 热更新，无需重打 APK（严格守住 10 GB 免费额度与 9 GB 硬上限，上传前必须 `rclone size` 预检）。
  - App 本体功能与 UI 升级走 **GitHub Release** + 应用内检查升级。
- **清晰的分层解耦（便于未来更强模型接手升级）**：
  - **采集层**：`scripts/xhs-crawl.mjs`、`scripts/enrich-x.mjs`、`extension/`、`server/ingest-server.mjs`
  - **数据结构层**：`src/domain/types.ts`、`server/data/documents.json`（不入 Git）
  - **AI 加工层**：`scripts/translate-bilingual.mjs`、`scripts/xhs-transcribe.mjs`、待建的 NotebookLM/Gemini 导入导出脚本
  - **发布与同步层**：`scripts/publish-r2.mjs`、`src/services/ingestClient.ts`
  - **展示与交互层**：`src/theme/tokens.ts`、`src/components/feed/ArticleCard.tsx`、`src/components/blocks/BlockRenderer.tsx`、`src/components/ui/LaunchSplash.tsx`、`src/app/`

### 未来更强模型接手时推荐优先升级的模块
1. **单图 OCR + 图文混排阅读器**（释放小红书 10+ 篇纯图集/PPT 帖与大量带文字截图的价值）。
2. **NotebookLM / Gemini App 双向协作脚本**（导出待读视频队列 → 固定 JSON/MD 模板一键回灌 → R2 热同步）。
3. **基于 494+ 篇真实语料的演进脉络批量生成与 R2 同步**（让 `syntheses` 和 `notes` 也支持云端热更新）。
4. **全站 UI 视觉精修与防盗链图片治理**（骨架屏、统一比例、Android 离线/公网图片稳定加载）。
