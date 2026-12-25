# Folio（拾页）分阶段迭代路线图

## Phase 1 · 高保真原生跨端原型（已完成）
- [x] Expo SDK 58 + Expo Router Universal 架构搭建（Android 原生 + PC Web 同构）
- [x] Claude 暖纸 / 羊皮护眼 / 暖炭夜读三套主题与字号/行距/衬线切换
- [x] Substack 专栏级原生内容块引擎（小红书多图画廊、X Thread 融合流、公众号洗版、双语对照与 PC 左右分栏、代码块、公式卡片、大图 Lightbox）
- [x] 对齐真实小红书 7+2 收藏专辑（`必备概念` / `RL & Reward` / `OPD-LIKE` / `可解释性` / `小想法新工具` / `绘图` / `前端` + 折叠生活区 `eat` / `美好地`）
- [x] 板块连续知识体系页（含 Diffusion RL 主流演进脉络示范与暖纸架构图）
- [x] 段落级高亮、个人批注、Claude 伴读抽屉与收藏源同步模拟器

---

## Phase 1.5 · 手机端体验深度精修（已完成）
- [x] **字体与中英文混排系统升级**：通过 `src/app/+html.tsx` 与 `src/theme/tokens.ts` 引入 `Newsreader` + `Noto Serif SC` + `Inter` 混排字体栈，优化字重阶梯、行高与抗锯齿质感
- [x] **原生级物理动效与手势**（基于零编译依赖的 RN 原生 `Animated` + `PanResponder` + `Vibration`，直连 Expo Go 可用）：
  - [x] 阅读页手机端向下滚动时顶栏平滑淡隐、上滑弹簧浮现（Substack 沉浸阅读手感）
  - [x] 底部抽屉（排版面板 / Claude 伴读 / 收录中心）升级为 `DraggableSheet` 跟手阻尼拖拽 Sheet（支持下拉关闭与弹簧回弹）
  - [x] 卡片按压微缩放（`SpringPressable` 0.982 弹簧反馈）
  - [x] 小红书多图画廊升级为原生 `pagingEnabled` 手指横滑分页 + 动态指示圆点 + 真图 Lightbox 全屏放大
- [x] **Substack 级信息密度与视觉呼吸感**：
  - [x] 首页「今日轻读」手机端采用无边框极细分割线的社论流（`editorial` 模式）+ 圆形作者徽章 + 右侧题图，彻底消除卡片套盒感
  - [x] 底部 Tab 栏精修为 Substack 极简暖纸样式（含顶部赤陶短指示条）
  - [x] 统一轻量触觉反馈（`src/utils/haptics.ts`：划句高亮、批注保存、导入完成、标记已消化）

---

## Phase 2 · 真实链接采集与本地/云端存储闭环（本地抓取引擎已打通）
- [x] 零依赖本地多平台抓取与持久化引擎 `server/ingest-server.mjs`（`npm run ingest-server`）：
  - [x] 微信公众号正文提取 + `/api/image-proxy` 防盗链原图代理
  - [x] X / Twitter 推文与配图真实抓取（FxTwitter API）
  - [x] 小红书图文提取 + 防登录墙「粘贴全文/分享口令快录」兜底
  - [x] arXiv 摘要与 ar5iv HTML 正文节选重排
  - [x] 通用网页技术博客正文与配图提取
  - [x] 自动归入 7+2 专辑并落盘 `server/data/documents.json`，前端启动自动合并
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
