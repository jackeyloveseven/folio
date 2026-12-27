<div align="center">

<img src="./docs/assets/icon-yanju.png" alt="作岩居图标" width="96" />

# Folio · 作岩居

**`Noon Underscore` 极净报刊美学 × 高密度信息流的原生跨端 AI 知识聚合与阅读器**

把分散在小红书收藏夹、X Bookmarks、微信转发公众号、网页博客与 arXiv 论文里的碎片链接，  
彻底提取全文与配图，重构为**真正看得进去**的原生专栏，并按专辑沉淀为连续演进的个人知识体系。

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-1F1D1A?style=flat-square&logo=expo&logoColor=FAF8F4)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-Universal-C96442?style=flat-square&logo=react&logoColor=white)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0%20Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node 22 Zero-Dep](https://img.shields.io/badge/Ingest%20Engine-Node%2022%20Zero--Dep-4B7A57?style=flat-square)](./server/ingest-server.mjs)

[项目介绍网页（GitHub Pages）](https://jackeyloveseven.github.io/folio/) · [国内直连下载 APK (v0.3.0)](https://img.jackeylove.me/folio/releases/Folio-Android-v0.3.0.apk) · [GitHub Releases](https://github.com/jackeyloveseven/folio/releases) · [视觉设计规范](./DESIGN.md) · [产品思想蓝图](./docs/VISION.md) · [待办清单](./TODO.md) · [系统架构](./docs/ARCHITECTURE.md) · [本地 API 参考](./docs/API.md) · [迭代路线图](./docs/ROADMAP.md)

<br/>

<a href="https://jackeyloveseven.github.io/folio/#cinema">
  <img src="./docs/assets/folio-poster.jpg" alt="Folio · 作岩居 1080p 产品概念短片预览" width="88%" />
</a>

<sub>▶ 点击上方封面观看 24 秒 1080p 原声概念短片（本地视频文件：<code>docs/assets/folio-intro.mp4</code>，渲染脚本：<code>scripts/render-intro-video.py</code>）</sub>

</div>

---

## 为什么做 Folio？

日常学习 AI 技术时，高质量内容散落在完全割裂的平台里：
- **小红书收藏夹**：算法笔记、排障经验、新工具推荐被淹没在九宫格图与广告评论中；
- **X (Twitter) Bookmarks**：极客长串（Thread）支离破碎，收藏之后几乎不再回翻；
- **微信转发给自己的公众号**：模板排版花哨、外链图片防盗链、充斥引导关注噪点；
- **海外技术博客 & arXiv 论文**：英文双栏 PDF 在手机上缩放痛苦，缺乏结构化双语对照。

传统稍后阅读工具只做「链接 + AI 摘要书签夹」，越存越焦虑。  
**Folio 的核心目标只有一个：彻底抽取原文与原图，原生重排，让你真正能安静看进去，并把碎片变成连续演进的知识体系。**

---

## 核心特性

### 1. 真原生跨端架构（不做 WebView 套壳）
- 基于 **Expo SDK 58 + Expo Router + React Native Universal**，同一套代码编译为 **Android 原生 App** 与 **PC 桌面端 Web**。
- 自建原生内容块排版引擎（**Unified Block AST**），支持 `hero_gallery`（手指横滑多图画廊 + Lightbox）、`thread_step`（X 长推融合流）、`bilingual`（手机逐段对照 / PC 50/50 左右分栏）、`figure`、`code`、`formula`、`key_table`、`quote`、`callout`。

### 2. `Noon Underscore` 商业级视觉与多布局设置（`v0.3.0`）
- 锁定 [DESIGN.md](./DESIGN.md) 视觉系统（基于 Stringers `Noon Underscore`）：**白纸 (`#FFFFFF`) / 骨色 (`#F4F1EA`) / 曜石 (`#0B0B0D`)** 三套主题，重字重无衬线标题 + 标志性方头电光蓝下划线（`FOLIO▁`）+ `DottedRule` 点状分割线 + 直角摄影缩略图与切角 eyebrow。
- **独立设置页（`src/app/settings.tsx`）与 3 种信息流布局实时切换**：
  - **报纸精编**：头条大图 + 右侧 `92×72` 直角缩略图 + 点状分割线。
  - **X 紧凑流**：更紧密纵向节奏 + 右侧 `64×52` 小方图，一屏扫读更多条。
  - **纯文速览**：隐藏缩略图，仅留来源/主题/状态微行与标题。
  - 同时支持头条大图开关、隐藏未完整卡片、仅看真实收录、主题/字体/字号/行距/双语模式、冷启动入场动画开关、R2 一键热同步与 R2 免梯直连检查更新（GitHub Releases 兜底）。
- **Cloudflare R2 免梯云端后端 + GitHub Actions 自动发版**：
  - 将个人 Cloudflare R2（`https://img.jackeylove.me/folio/`）作为国内免梯子可用的云端内容与更新服务器，统一守住 10 GB 免费额度（9 GB 硬红线，每次上传前强制 `rclone size r2:my-public-assets --json` 预检；当前桶总占用约 **250 MB**）：
    - `feed.json`：494 篇真实库边缘热更新，内容更新免重装 APK。
    - `folio/media/<sha1>.<ext>`：自动增量镜像境外配图（`pbs.twimg.com`、博客等 86/86 张），国内不开梯子同样正常加载配图。
    - `release.json` + `releases/Folio-Android-v*.apk`：App 内检测更新与下载优先走 R2 免梯直连，自动清理旧版本 APK 仅保留最新版。
  - **可复现资产与发版脚本**：
    - `npm run publish-r2`（`scripts/publish-r2.mjs`）：增量镜像境外配图并重写发布 `feed.json`。
    - `npm run publish-release-r2`（`scripts/publish-release-r2.mjs`）：拉取最新 Release APK 与 `release.json` 同步上传至 R2。
    - `scripts/build-icons.py`：由兰亭行楷「岩」字原图按小米同款超椭圆（`n=4.6`）朱砂红微渐变合成全套 7 个平台图标。
    - `scripts/render-intro-video.py`：本机 Chrome 无头渲染 + numpy 环境音 + FFmpeg 编码生成 1080p 概念短片与封面。
  - **GitHub Actions 云端打包**（`.github/workflows/release-apk.yml`）：推送 `v*` tag 或手动触发即可自动编译真机 ARM 架构（`arm64-v8a,armeabi-v7a`）Release APK 并发布至 GitHub Releases（已内置 `expo-modules-core` CMake 针对 `react-native-worklets 0.15` 的 `WORKLETS_STABLE_API_TARGET` 补丁）。
- **零 AI 额度采集与严苛审查**：小红书非视频笔记通过 `scripts/xhs-crawl.mjs`（本地 Edge CDP 直读 `__INITIAL_STATE__`）低频补抓；`npm run audit-docs` 支持截断、`Show more`、悬空标点、尾随空白与双语覆盖率全量检查。

### 3. 三层渐进披露阅读体验（历史设计基线）
拒绝把所有筛选、标签、教程和工具按钮平铺在第一屏，整站按 **L1 → L2 → L3** 严格分层：
- **L1 静态阅读面（UI/UX Pro Max 2.0 刊物美学）**：极简报头、X/Substack 下划线视角切换（`精选 / 待读 / 已消化`）；首条文章呈现「头条画报封面卡」（极简纯矢量抽象艺术封面 `EditorialArtwork` + 半透明主题微标 + 衬线大标题 + 阅读进度），其余次条全端采用极净无盒发丝分割 `Editorial` 社论流（6.5px 语义色点 + 1:1 矢量缩略图，彻底告别缩微蚂蚁字与重盒堆叠）；桌面左栏采用精致 `BookMarked` 矢量徽章与 Apple/Claude 一体式 Segmented Control 主题滑块；知识体系采用柔和纸面投影的双列精装书脊卡。
- **L2 上下文浮层**：正文滚过主标题后顶栏静静浮现短标题；移动端悬浮底部 **Reading Dock**（下滑淡隐 / 上滑回弹，拇指区直达目录、双语与问 Claude）；轻触任意段落浮现高亮/批注/问 Claude 胶囊条；段落内联批注默认收敛为 1 行微标，点击按需展开；X Thread 以左细竖线连贯呈现，Lightbox 支持多图左右翻页与点背板关闭。
- **L3 专注工作台抽屉（跨端自适应 `DraggableSheet`）**：移动端为跟手阻尼底抽屉，PC 宽屏（`>= 920px`）自动切为居中精致浮窗，承载真实平滑跳转的章节目录（TOC）、带实时排版预览卡的排版面板、来源筛选与更多阅读动作；PC 阅读器采用左导航 | 中文章（含专属顶栏与无框刊头页眉）| 右贯通 Claude 伴读栏三栏规范，支持 `t`（目录）/ `a`（排版）/ `c`（伴读）/ `Esc`（收起）快捷键。
- **笔记 → 原段落精准回跳闭环**：在「高亮与笔记」点击任意来源溯源，自动平滑滚至原文对应段落并点亮暖赤陶左标线与批注。
- **三套 WCAG AA 高对比语义色板 & 字体栈**：默认暖纸（`#F9F7F2` / 墨黑 `#141210` / 赤陶 `#C45A3B`）、羊皮护眼（`#F2EAD7`）、暖炭夜读（`#141210` / `#F2EDE5` / 柔和赤陶 `#E07A57`）；全站统一 1.8–1.9px Lucide 矢量线性图标，Web 端加载 `Newsreader` + `Noto Serif SC` + `Inter`。

### 3. 双视角「来源体系（Sources Hub）」与零依赖多平台抓取
将所有采集与引擎配置收口至一级页面 `来源体系（/sources）`，以 X/Claude Settings 风格下划线双视角分层组织：
1. **视角一 · 平台与导入**：单一分组列表清晰呈现 3 大平台收藏源（小红书本机 Cookie / X 公开推文直抓 / 微信洗版与防盗链代理）与 3 大专项导入通道（网页链接批量导入 / PDF & arXiv 论文导入 / 文本与口令兜底快录），点选具体行再进入专属 L3 向导抽屉；凭据仅存本机 `server/data/sources.local.json`（已被 `.gitignore` 严格排除，永不明文回显）。
2. **视角二 · 引擎与日志**：本地抓取引擎（`:8787`，现已内置同源托管 `dist/` 桌面前端）、Firecrawl / 自定义 HTTP MCP 抓取桥接配置，以及本次会话导入明细日志。

内置纯 Node 22 原生服务 `server/ingest-server.mjs`（无需安装任何额外后端依赖）：

| 来源平台 | 抓取与重排能力 | 配图处理 |
|---|---|---|
| **微信公众号** (`mp.weixin.qq.com`) | 提取标题、公众号名、段落/引言/代码块，去除噪点 | 自动过 `/api/image-proxy` 补微信 Referer 防裂图 |
| **X / Twitter** (`x.com` / `twitter.com`) | 经 FxTwitter 接口拉取正文、引用推文与时间线，重构为 `thread_step` | 高清原图全量代理与 Lightbox 放大 |
| **小红书** (`xiaohongshu.com` / `xhslink.com`) | 解析内嵌状态与多图生成横滑画廊；遇登录墙自动引导「文本快录」兜底 | 自动补小红书 Referer 代理 |
| **arXiv 论文** (`arxiv.org`) | 拉取官方元数据摘要 + 尝试抓取 `ar5iv` HTML 正文流体化重排 | 自动适配手机单栏阅读 |
| **通用技术博客** | 清洗 `<script>/<style>/<nav>`，提取正文层级与代码块 | 封面图与内联配图自动代理 |

所有抓取文章自动按关键词归入对应专辑（也可手动指定），并持久化落盘到 `server/data/documents.json`（已默认 `.gitignore`，保护个人隐私）。

### 4. 按专辑沉淀「务实、少 AI 味」的连续知识体系
- 对齐个人真实学习专辑分类：`必备概念`、`RL & Reward`、`OPD-LIKE`、`可解释性`、`小想法新工具`、`绘图`、`前端`（外加折叠生活灵感区 `eat`、`美好地`）。
- 面向 **PC 端模型 Skill（`folio-synthesize`）** 设计了完整的增量提炼契约：按**「问题 → 改法 → 收益 → 新瓶颈」**梳理技术演进（内置 `Diffusion RL` 示范脉络：`Flow-GRPO → DiffusionNFT → 细粒度奖励与防 Hacking`），**架构图与文字咬合**、每条判断可点回原收藏溯源。

---

## 系统架构

```mermaid
flowchart TB
    subgraph Sources["多平台现成收藏链接"]
        S1["小红书收藏夹"]
        S2["X Bookmarks"]
        S3["微信公众号"]
        S4["arXiv / 技术博客"]
    end

    subgraph Engine["本地/云端内容重构服务 (server/ingest-server.mjs)"]
        E1["分平台解析器 + 文本快录兜底"]
        E2["/api/image-proxy 防盗链图片代理"]
        E3["Unified Block AST 清洗器"]
        E4[("server/data/documents.json")]
        E1 --> E3
        E2 --> E3
        E3 --> E4
    end

    subgraph App["Folio Universal App (Expo SDK 58 + RN)"]
        A1["Android 原生端\nEditorial 流 / 跟手抽屉 / 沉浸阅读"]
        A2["PC 宽屏 Web 端\n左侧专辑栏 / 680px 暖纸 / 双语分栏"]
    end

    subgraph Skill["PC 端知识体系提炼层 (folio-synthesize)"]
        K1["增量扫描新增全文 + 个人高亮批注"]
        K2["生成连续演进脉络 + 暖纸 SVG 架构图"]
        K1 --> K2
    end

    S1 & S2 & S3 & S4 --> E1
    E4 --> A1 & A2
    E4 --> K1
    K2 --> A1 & A2
```

---

## 直接下载（R2 国内直连 & GitHub Releases）

- **Android 安卓端（国内免梯直连推荐）**：直接下载最新版 [Folio-Android-v0.3.0.apk](https://img.jackeylove.me/folio/releases/Folio-Android-v0.3.0.apk)（约 49 MB，已包含「作岩居」新名称与朱砂红「岩」字图标；更新清单见 `https://img.jackeylove.me/folio/release.json`）。
- **备用通道（[**GitHub Releases 页面**](https://github.com/jackeyloveseven/folio/releases)）**：
  - **Android 安卓端（`Folio-Android-*.apk`）**：已签名的独立原生 Release APK（内置完整 React Native 引擎与离线 JS Bundle），下载到手机直接安装即可使用，无需 Expo Go。
  - **Windows 电脑端（`Folio-Desktop-Windows-*.zip`）**：已内置生产构建前端与本地全平台抓取引擎，解压后双击 `Folio-无黑框启动.vbs`（或 `启动 Folio 作岩居.bat`），将以独立无地址栏原生桌面窗口启动（仅需本机 Node.js 20+）。
  - **macOS / Linux 电脑端（`Folio-Desktop-macOS-Linux-*.tar.gz`）**：解压后运行 `bash start-folio.sh` 即可同源启动。

---

## 开发模式启动

### 环境要求
- **Node.js 20+**（推荐使用 **Node.js 22+**，内置 `fetch` 零依赖运行本地抓取服务）
- Android 真机体验需安装 **Expo Go**

### 1. 安装依赖

```bash
git clone https://github.com/jackeyloveseven/folio.git
cd folio
npm install
```

### 2. 启动本地多平台真实抓取服务（终端 1）

```bash
npm run ingest-server
```

服务默认监听 `http://0.0.0.0:8787`：
- PC 浏览器访问自动连接 `http://localhost:8787`；
- 同一局域网下的 Android 真机，可在 App 内「收录中心 → 地址」填入电脑局域网 IP（如 `http://192.168.1.10:8787`）即可实时抓链接入库。

### 3. 启动 PC Web 与 Android 预览（终端 2）

```bash
npx expo start --web
```

- **PC 端**：浏览器打开终端输出的地址（默认 `http://localhost:8081`）。
- **Android 真机**：打开 Expo Go 扫描终端二维码即可真机体验。

> **Windows 常见问题**：若启动 Metro 时看到 `dotslash error: failed to create directory ...\AppData\Local\dotslash\... (os error 5)`，这是 React Native DevTools 自动拉取缓存目录权限冲突（已自动回退 fallback，不影响运行）；可清理该目录或设置 `$env:DOTSLASH_CACHE="$env:TEMP\dotslash-cache"` 消除提示。

### 4. 浏览器收录插件（已登录的小红书 / 微信 / X）

Chrome / Edge 打开 `chrome://extensions` → 开发者模式 → 「加载已解压的扩展程序」选择 [`extension/`](./extension/README.md)。
在已登录的收藏夹、公众号文章或 X Bookmarks 页面点插件图标，即可把当前页正文与原图送往 `POST /api/ingest-clip`，
或批量把本页链接送往 `/api/ingest`。插件只复用浏览器合法登录态，不读取、不上传任何 Cookie。

引擎离线时，批量链接与 PDF / arXiv 导入不再插入"离线演示"假文档，而是明确提示启动 `npm run ingest-server`
（或核对「来源 → 引擎与日志」里的引擎地址），并可一键转「文本快录」先记下内容。

**配图离线可读**：`/api/image-proxy` 把成功代理的图片按 URL hash 幂等缓存到 `server/data/image-cache/`
（已 `.gitignore`，200MB 预算内只增不删），命中时直接读本地文件；上游失效或断网后已读过的配图仍可显示。
响应头 `X-Folio-Cache: MISS|HIT|BYPASS` 与 `GET /api/image-cache/status` 可查看命中情况；
代理超时可用 `FOLIO_IMAGE_TIMEOUT_MS` 调整。

**批量并发**：`POST /api/ingest` 以并发池（同时 3 条）抓取去重后的链接（单次上限 20 条），响应带 `elapsedMs`；
前端请求 120s 超时并给出可操作提示。实测三条真实链接串行 7.7s → 并发 2.6s。

本机所有 JSON 数据仓统一走「临时文件 + 重命名」原子写（避免半截 JSON 损坏整仓），
并发请求下的读-改-写为同步连续操作；已用 6 个并发请求验证 3 篇快录与 3 条日志零丢失、无临时文件残留。

**MCP / Firecrawl 桥接已实测**：`POST /api/sources/config` 保存的 `mcp` 配置即时生效，
`preferMcpForWeb` 开启时优先走桥接、关闭时直抓正文不足再回退；两条分支均已用本地 mock 桥接端点验证
`markdownToBlocks` 重排与质量闸门放行。

前端所有引擎请求（批量链接 / 文本快录 / PDF 导入 / 伴读 / 提炼 / 导出）均带超时与可操作错误提示；
未附原帖链接的文本快录会生成唯一 `originalUrl`，连续多篇快录不会互相覆盖。

**Reader 兜底可诊断**：`FOLIO_JINA_BASE_URL`（默认 `https://r.jina.ai`）、`FOLIO_JINA_KEY`（可选 Bearer，密钥不回显）、
`FOLIO_JINA_READER=0` 控制公开 Reader 通道；`/api/health` 的 `reader` 字段给出 `enabled/baseUrl/hasKey/lastError`，
抓取失败提示会附带最近一次 Reader 故障原因。已用本地 mock Reader 端点验证「直抓正文不足 → Reader 重排入库」完整链路。

### 5. 伴读问答（真实 AI 接口）

阅读器里的「问 Claude 伴读」已改为真实请求：选中段落 + 文档标题 + 最近对话由 `POST /api/ask` 组装，
经 OpenAI 兼容 `chat/completions` 接口作答，失败时显示可操作错误而不是模板答案。默认使用本机 Magpie 网关
`http://127.0.0.1:3425/v1`，可用以下引擎环境变量换成任意自建/云端端点（密钥只从环境变量读，绝不回显）：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `FOLIO_AI_BASE_URL` | `http://127.0.0.1:3425/v1` | OpenAI 兼容端点前缀 |
| `FOLIO_AI_MODEL` | `clinepass/cline-pass/deepseek-v4.1-flash` | 首选模型 |
| `FOLIO_AI_KEY` / `MAGPIE_GATEWAY_KEY` | 空 | Bearer 鉴权密钥 |
| `FOLIO_AI_FALLBACK` | 启用 | 设 `0` 关闭「`/models` 动态候选 + 缓存上次成功模型」的自动回退 |
| `FOLIO_AI_TIMEOUT_MS` | `60000` | 单次上游调用超时 |

`/api/health` 的 `ai` 字段只返回 `baseUrl` / `model` / `hasKey` / `configured`，便于检查就绪状态。

同一套 AI 通道还驱动 `POST /api/synthesize`：板块页「增量提炼」把该板块真实收录全文与你的高亮批注送进引擎，
由模型按「问题 → 改法 → 收益 → 新瓶颈」产出结构化 `KnowledgeSynthesis`（版本号递增、每条脉络带原文溯源），
失败时在页面顶部明确报错而非写入模板文案。
每次提炼按板块留档到 `server/data/syntheses.local.json`，顶栏「版本历史」可查看各版心智模型与相对上一版新增的脉络。

板块页「导出网页」会把当前知识体系、版本历史、脉络溯源与收录全文清单生成**零外部依赖的单文件 HTML**，
落盘 `exports/`（已 `.gitignore`）并可直接打开预览，方便归档或分享为个人知识库静态页。

「来源体系 → 平台连接」里的同步按钮也已改为**真实刷新**：从 `/api/health` 与 `/api/documents` 拉取引擎已落盘的收录，
只把新增的真实文档合并进列表并写入导入日志；不再插入预置示范文档，引擎离线时明确报错。

**阅读状态持久化**：高亮批注与阅读进度由 `GET/POST /api/state` 存入 `server/data/app-state.local.json`
（同样已被 `.gitignore` 排除），App 启动时恢复、变更后防抖 700ms 自动回写，刷新页面或换浏览器不再丢失笔记与「已消化」状态。

**导入日志持久化**：`GET/POST /api/logs` 把「来源体系 → 引擎与日志」的每条导入明细落盘
`server/data/ingest-logs.local.json`（最多 30 条），启动时恢复，收录/同步/提炼记录刷新后仍在。

**Cloudflare R2 云端热更新与免重装 APK**：电脑端采集/批量扫论文后，运行 `npm run publish-r2`（或在桌面端「来源体系 → 引擎与日志」点「推送当前库到 R2」），自动检查 10GB 免费额度并还原原图 URL，生成脱敏 `feed.json` 上传至个人 Cloudflare R2（`https://img.jackeylove.me/folio/feed.json`）。手机端离线启动时自动拉取最新 Feed 并缓存在 `AsyncStorage`，无需重新编译安装 APK 即可热更新全部文章；同时 App 内置「检查更新 → 下载新版 APK 升级」（对接 GitHub Releases）。

**NotebookLM 风格批量论文 & AI 识图**：`PdfArxivSheet` 支持多选/拖拽最多 20 份本地 `.pdf` 队列解析与多行/整段文本自动提取最多 20 篇 arXiv 论文；阅读器「更多」抽屉内置 **AI 识别图片中的文字**（`POST /api/ocr-images`），可将小红书干货图集转录为可搜索、可批注的正文段落。

### 6. EAS 构建准备（Android / OTA）

`app.json` 已配置 `android.package: com.folio.reader` 与 `runtimeVersion: { "policy": "fingerprint" }`（原生层变化时自动更新兼容版本）；
`eas.json` 提供 `development` / `preview` / `production` 三套构建 profile 与 `production` 提交配置。
登录 Expo 账号后即可执行 `npx eas-cli@latest build --platform android --profile preview` 或
`npx eas-cli@latest update --channel production`。当前机器未登录 Expo、无已授权的 Android 设备/模拟器，
因此未执行真实云端构建；`npx @expo/agent-cli status` 显示 Expo Go 兼容、`ota: safe to publish`。

---

## 目录结构

```text
folio/
├── docs/
│   ├── index.html                         # GitHub Pages 暖纸风项目介绍网页（零构建直出）
│   ├── ARCHITECTURE.md                    # 系统架构、Block AST 协议与多平台采集方案
│   ├── API.md                             # 本地引擎接口 / 环境变量 / 数据文件参考
│   ├── KNOWLEDGE_SYNTHESIS_SKILL.md       # PC 端模型提炼知识体系 Skill 规范与契约
│   └── ROADMAP.md                         # 分阶段迭代路线图
├── extension/                             # Chrome/Edge 收录插件（MV3：content / background / popup）
│   └── selfcheck.mjs                      # 零依赖提取器自检（node extension/selfcheck.mjs）
├── scripts/
│   └── publish-r2.mjs                     # 免费额度预检 + 脱敏推送 feed.json 至 Cloudflare R2
├── server/
│   ├── ingest-server.mjs                  # 零依赖本地多平台抓取服务与防盗链图片代理
│   └── data/                              # 本机数据仓（正文 / 凭据 / 状态 / 日志 / 版本 / 图片缓存，均已 gitignore）
├── src/
│   ├── app/
│   │   ├── +html.tsx                      # Web 字体加载（Newsreader / Noto Serif SC / Inter）
│   │   ├── _layout.tsx                    # 根路由、Provider、自适应外壳与全局快速收录路由
│   │   ├── (tabs)/                        # 今日轻读 / 知识体系 / 来源体系 / 高亮笔记
│   │   ├── collection/[id].tsx            # 板块连续知识体系页 + 架构图 + 板块全文流
│   │   └── read/[id].tsx                  # 原生沉浸阅读器（淡隐顶栏 / 双语对照 / 伴读）
│   ├── components/
│   │   ├── blocks/BlockRenderer.tsx       # 原生内容块引擎（横滑画廊 / Lightbox / Thread / 双语）
│   │   ├── feed/ArticleCard.tsx           # Substack 风格无框社论卡片
│   │   ├── illustrations/PaperFigures.tsx # 响应三套主题的暖纸 SVG 架构图
│   │   ├── ingest/                        # 快速切入总控 + 批量链接 / PDF&arXiv / 文本快录专项抽屉
│   │   ├── sources/                       # 平台登录态向导（小红书/X/微信）& MCP 桥接配置抽屉
│   │   ├── layout/AdaptiveShell.tsx       # PC 宽屏左侧栏 ↔ Android 移动端自适应外壳
│   │   ├── reader/                        # 跟手排版面板 & Claude 伴读抽屉
│   │   └── ui/                            # SpringPressable & DraggableSheet 交互原语
│   ├── data/                              # 7+2 专辑定义、Diffusion RL 示范脉络与种子文章
│   ├── domain/types.ts                    # 核心领域模型（Document / Block AST / Synthesis）
│   ├── services/ingestClient.ts           # 本地抓取引擎客户端
│   ├── store/AppContext.tsx               # 全局状态管理与偏好持久化
│   ├── theme/tokens.ts                    # 暖纸 / 羊皮 / 暖炭三套语义色板
│   └── utils/haptics.ts                   # 原生轻触震动反馈
├── app.json
├── eas.json                               # EAS Build / Submit / Update 构建 profile
├── eslint.config.js                       # Expo flat lint 配置
├── package.json
└── tsconfig.json

构建与运行产物：`dist/`（桌面 Web 前端同源托管）、`exports/`（导出的静态知识页）、`backups/`（改动备份与验证样本）。
```

---

## 迭代路线图

- [x] **Phase 1**：Expo SDK 58 原生跨端原型、暖纸/羊皮/暖炭三主题、Block AST 引擎、7+2 专辑与 Diffusion RL 演进知识页
- [x] **Phase 1.5**：Substack × X × Claude 三层渐进披露阅读架构全量精修（Editorial 无框流、悬浮 Reading Dock、笔记回跳原段落定位、桌面三栏严格归属与阅读快捷键、跨端自适应 `DraggableSheet`、双视角来源体系）
- [x] **Phase 2（本地闭环 & 双端发行）**：零依赖多平台抓取服务（内置同源 `dist/` 桌面托管 + 微信/X/小红书/arXiv/PDF + 防盗链图片代理 + MCP 桥接）、1080p 概念短片与 GitHub Pages 互动官网、GitHub Releases 安卓原生 APK 与电脑端便携包
- [x] **Phase 2（批量采集 & R2 云端热更新）**：[Chrome/Edge 浏览器收录插件 v2](./extension/README.md)（支持浏览器同源滚动采集、增量去重追平、小红书 11 专辑映射、X 引用推文与外链提取）+ Cloudflare R2 云端热更新（`img.jackeylove.me/folio/feed.json`）+ NotebookLM 风格批量 PDF/arXiv + AI 识图提文字
- [x] **Phase 3**：以本地引擎 `POST /api/synthesize` + 板块页「增量提炼」落地知识体系增量提炼，支持版本历史对比与零依赖单文件静态网页导出（详见 `docs/ROADMAP.md`）
- [ ] **Phase 4**：构建配置已就绪（`android.package` / fingerprint runtime policy / `eas.json` 三套 profile）；仍待接入 Android `expo-share-intent` 系统分享、EAS 云端构建与真机验证（本机未登录 Expo、无已授权设备）
- [ ] **Phase 5**：基于预留 `mediaType: 'video'` 扩展 B 站 / YouTube / 小红书视频图文章节化精读

详细说明见 [`docs/ROADMAP.md`](./docs/ROADMAP.md)。

---

## License

MIT
