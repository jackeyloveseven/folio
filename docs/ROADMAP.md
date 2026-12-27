# Folio（作岩居）分阶段迭代路线图

## Phase 1 · 高保真原生跨端原型（已完成）
- [x] Expo SDK 58 + Expo Router Universal 架构搭建（Android 原生 + PC Web 同构）
- [x] Claude 暖纸 / 羊皮护眼 / 暖炭夜读三套主题与字号/行距/衬线切换
- [x] Substack 专栏级原生内容块引擎（小红书多图画廊、X Thread 融合流、公众号洗版、双语对照与 PC 左右分栏、代码块、公式卡片、大图 Lightbox）
- [x] 对齐真实小红书 7+2 收藏专辑（`必备概念` / `RL & Reward` / `OPD-LIKE` / `可解释性` / `小想法新工具` / `绘图` / `前端` + 折叠生活区 `eat` / `美好地`）
- [x] 板块连续知识体系页（含 Diffusion RL 主流演进脉络示范与暖纸架构图）
- [x] 段落级高亮、个人批注、Claude 伴读抽屉与收藏源同步模拟器

---

## Phase 1.5 · Substack × X × Claude 三层渐进披露体验精修（已完成）
- [x] **全站三层信息层序架构（L1 阅读面 → L2 上下文浮层 → L3 跨端工作台）**：
  - [x] 首页、知识库、演进专辑、笔记与来源体系全面统一为极简报头 + 下划线视角分段，彻底去除表面平铺的大按钮、重复标签与盒套盒噪点
  - [x] 阅读器新增滚动后顶栏短标题淡入、默认折叠的 30 秒速览、移动端悬浮底部 **Reading Dock**（下滑淡隐 / 上滑回弹）与真实平滑滚动跳转的章节目录（TOC）
  - [x] 桌面端三栏归属严格化（顶栏与进度丝线仅归属中央文章栏，右侧 Claude 伴读贯通到底，左栏来源状态收敛为单行胶囊），新增桌面快捷键（`t` / `a` / `c` / `Esc`）
  - [x] **「高亮与笔记 → 原段落」精准回跳闭环**：点选任意溯源笔记自动滚至原文对应段落、点亮暖赤陶定位标线并自动展开批注
  - [x] `DraggableSheet` 跨端自适应：移动端为阻尼跟手底抽屉，桌面宽屏自动切换为贴合内容的居中圆角浮窗；排版面板新增所见即所得实时预览卡
  - [x] 字体与触觉细节：`Newsreader` + `Noto Serif SC` + `Inter` 混排字体栈、`SpringPressable` 微弹簧按压与 `Vibration` 轻触反馈、多图 Lightbox 左右翻页

---

## Phase 2 · 真实链接采集、来源体系与双端发行闭环（本地引擎 & 双端 Release 已打通）
- [x] 双视角「来源体系（`/sources`）」：分块收纳平台登录态（小红书 / X / 微信）、专项导入通道（批量链接 / 本地 PDF & arXiv / 文本口令快录）、MCP 桥接与导入日志
- [x] 零依赖一体化引擎 `server/ingest-server.mjs`：
  - [x] 内置同源 `dist/` 静态托管，支持电脑端单进程一键启动无边框桌面窗口
  - [x] 微信公众号正文提取 + `/api/image-proxy` 防盗链原图代理
  - [x] X / Twitter 推文与配图真实抓取（FxTwitter API）
  - [x] 小红书图文提取（本机 Cookie 登录态）+ 防登录墙「文本/口令快录」兜底
  - [x] arXiv 摘要 / ar5iv HTML 与本地 `.pdf` 文本流解压流体化重排
  - [x] 通用网页技术博客正文提取 + Firecrawl / 自定义 HTTP MCP 桥接回退
  - [x] 自动归入 7+2 专辑并落盘 `server/data/documents.json`（凭据隔离存于 `sources.local.json`）
- [x] 官网与发行版交付：1080p 有声概念短片 + GitHub Pages 旗舰交互官网 + GitHub Releases 双端发行包（Android 原生签名 APK + Windows / macOS / Linux 电脑端便携包）
- [x] 编写极简 PC 浏览器插件（Chrome/Edge，见 `extension/README.md`）：在已登录的小红书收藏夹、X Bookmarks 与公众号文章页，一键收录当前页结构化正文/原图（`POST /api/ingest-clip`），或批量导出本页原链接/已渲染帖子入库（`POST /api/ingest` / `POST /api/ingest-clips`，单次上限 20 条）
- [x] 真实个人平台接口闭环：`POST /api/sources/test`（三平台连通性校验）、`POST /api/sources/sync`（小红书收藏、X API v2 书签、微信 WeWe-RSS/RSSHub 订阅同步）、`PATCH/DELETE /api/documents/:id` 文档专辑调整与删除、首页搜索与「仅显示真实收录」开关、来源页运行诊断卡
- [x] **Cloudflare R2 云端热更新与离线缓存 + 应用内 APK 检查升级**（`npm run publish-r2` / `POST /api/publish-r2` → `https://img.jackeylove.me/folio/feed.json` + GitHub Releases `checkLatestAppRelease`）：手机端离线/独立启动时自动拉取最新文章并缓存在 `AsyncStorage`，App 新版本支持在「来源体系 → 引擎与日志」一键检查更新并下载新版 APK 升级
- [x] **NotebookLM 风格批量论文工作台 & AI 图片文字识别**：支持多选/拖拽批量 PDF 队列与多行 arXiv 批量提取，阅读器支持一键调用多模态 AI 识别小红书干货图文字（`POST /api/ocr-images`）
- [x] **Browser Extension v2**：支持浏览器同源无限量滚动采集与增量去重追平（`/api/documents/urls`）、X 新版 `/i/history` 引用推文与外链卡片、小红书 11 个专辑对齐（含 `ai开发`、`面经`）

---

## Phase 3 · PC 端知识体系提炼 Skill 真实闭环
- [x] 落地 `folio-synthesize` 能力：以本地引擎 `POST /api/synthesize` + 前端板块页「增量提炼」按钮实现（比外部 Claude Code Skill 更贴近 App 内闭环）
- [x] 按板块增量扫描新增文章 + 用户高亮批注，由真实 AI 接口产出务实少 AI 味的连续演进文档与版本递增，沿用主题色矢量架构图与原文溯源
- [x] 板块知识页支持版本历史对比（`GET /api/synthesis-history` + 顶栏「版本历史」浮层，展示每版心智模型、模型名、脉络与相对上一版新增认知）
- [x] 静态网页导出：`POST /api/export` 生成零依赖单文件暖纸风 HTML 落盘 `exports/`，板块页「导出网页」一键生成并可打开预览，含核心认知、演进脉络与原文溯源、版本历史、收录全文清单

---

## Phase 4 · Android 真机深度集成与对外发布准备

_构建配置已就绪_：`app.json` 有 `android.package` 与 fingerprint runtime policy，`eas.json` 有三套构建 profile；
本机未登录 Expo、无 Android 设备/模拟器，故以下构建与真机项仍未执行。
- [ ] 接入 `expo-share-intent`：在 Android 小红书 / 微信 / X 里点击系统「分享 → Folio」静默入库
- [ ] 通过 EAS Build 打出正式 Android APK / AAB，优化列表虚拟化与手势阻尼
- [ ] 补齐账号体系与私密专辑权限控制（对外发布就绪）

---

## Phase 5 · 视频内容优化
- [ ] 基于预留的 `mediaType: 'video'` 与 `videoMeta`，支持 B站 / YouTube / 小红书视频链接导入
- [ ] 自动抽取字幕/音频转写、提取关键帧 PPT/界面截图、按章节重构为「图文混排精读版 + 时间戳回看」，让长视频也能像读专栏一样快速吸收
