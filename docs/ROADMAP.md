# Folio（拾页）分阶段迭代路线图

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
- [ ] 编写极简 PC 浏览器插件（Chrome/Edge）：在已登录的小红书收藏夹与 X Bookmarks 页面，一键按专辑批量导出原链接与图文正文入库
- [ ] 可选升级云端同步后端（Cloudflare D1 + R2）实现公网跨设备实时同步

---

## Phase 3 · PC 端知识体系提炼 Skill 真实闭环
- [ ] 落地 Claude Code Skill `folio-synthesize`（详见 `docs/KNOWLEDGE_SYNTHESIS_SKILL.md`）
- [ ] 支持按板块增量扫描新增文章 + 用户高亮批注，生成务实少 AI 味的连续演进文档与自定义 SVG 架构图
- [ ] 板块知识页支持版本历史对比（查看 `v1.1 → v1.2` 新增了哪些认知）与静态网页导出（沉淀为个人可分享的知识库站点）

---

## Phase 4 · Android 真机深度集成与对外发布准备
- [ ] 接入 `expo-share-intent`：在 Android 小红书 / 微信 / X 里点击系统「分享 → Folio」静默入库
- [ ] 通过 EAS Build 打出正式 Android APK / AAB，优化列表虚拟化与手势阻尼
- [ ] 补齐账号体系与私密专辑权限控制（对外发布就绪）

---

## Phase 5 · 视频内容优化
- [ ] 基于预留的 `mediaType: 'video'` 与 `videoMeta`，支持 B站 / YouTube / 小红书视频链接导入
- [ ] 自动抽取字幕/音频转写、提取关键帧 PPT/界面截图、按章节重构为「图文混排精读版 + 时间戳回看」，让长视频也能像读专栏一样快速吸收
