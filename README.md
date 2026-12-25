<div align="center">

# Folio · 拾页

**Claude 暖纸质感 × Substack 专栏节奏的原生跨端 AI 知识聚合与阅读器**

把分散在小红书收藏夹、X Bookmarks、微信转发公众号、网页博客与 arXiv 论文里的碎片链接，  
彻底提取全文与配图，重构为**真正看得进去**的原生专栏，并按专辑沉淀为连续演进的个人知识体系。

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-1F1D1A?style=flat-square&logo=expo&logoColor=FAF8F4)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-Universal-C96442?style=flat-square&logo=react&logoColor=white)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0%20Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node 22 Zero-Dep](https://img.shields.io/badge/Ingest%20Engine-Node%2022%20Zero--Dep-4B7A57?style=flat-square)](./server/ingest-server.mjs)

[项目介绍网页（GitHub Pages）](https://jackeyloveseven.github.io/folio/) · [观看 1080p 产品短片](https://jackeyloveseven.github.io/folio/#cinema) · [系统架构](./docs/ARCHITECTURE.md) · [PC 端知识提炼 Skill 规范](./docs/KNOWLEDGE_SYNTHESIS_SKILL.md) · [迭代路线图](./docs/ROADMAP.md)

<br/>

<a href="https://jackeyloveseven.github.io/folio/#cinema">
  <img src="./docs/assets/folio-poster.jpg" alt="Folio · 拾页 1080p 产品概念短片预览" width="88%" />
</a>

<sub>▶ 点击上方封面观看 36 秒 1080p 原声概念短片与交互式「一秒洗版实验室」（本地视频文件：<code>docs/assets/folio-intro.mp4</code>）</sub>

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

### 2. Claude 暖纸感 × Substack 手机端精修体验
- **三套语义色板**：默认暖纸（`#FAF8F4` + 赤陶 `#C96442`）、羊皮护眼（`#F3EBD8`）、暖炭夜读（`#1A1816`），连同内置 SVG 架构图自动响应主题色。
- **中英文混排字体栈**：Web 端加载 `Newsreader` + `Noto Serif SC` + `Inter`，支持一键切换衬线/无衬线、字号与行距。
- **Substack 级手势与克制节奏**：
  - 手机端首页采用无框极细分割线 `Editorial` 社论流，告别盒套盒的视觉疲劳；
  - 阅读页下滑平滑淡隐顶栏、上滑弹簧浮现；
  - 排版面板、Claude 伴读抽屉、收录中心在手机端均为跟手阻尼拖拽底部抽屉（`DraggableSheet`）；
  - 卡片按压微弹簧（`SpringPressable`）与轻量触觉反馈（`Vibration`）。

### 3. 分层「来源体系（Sources Hub）」与零依赖多平台抓取
告别把所有工具按钮扁平堆在阅读首页的做法，将内容采集收口至独立一级页面 `来源体系（/sources）`，按 **4 个递进区块**组织：
1. **平台账号与收藏源**：小红书（本机 Cookie 绑定绕过登录墙）、X/Twitter（FxTwitter 零登录直抓 + 书签会话扩展）、微信（公众号洗版 + 防盗链代理），点击单卡进入各自专属向导；凭据仅存本机 `server/data/sources.local.json`（已被 `.gitignore` 严格排除，永不明文回显）。
2. **专项导入工作台**：
   - **网页链接批量导入**：多行粘贴自动识别平台徽章、指定专辑并逐条反馈结果；
   - **PDF & arXiv 论文导入**：支持本地 `.pdf` 上传解压文本流流体化重排，或输入 arXiv 编号走 `ar5iv` HTML 双语阅读；
   - **文本 / 分享口令快录**：应对强风控场景的零阻碍兜底入口。
3. **本地引擎与 MCP 抓取桥接**：统一管理 `:8787` 本地服务（支持局域网手机联动）及 Firecrawl / 自定义 HTTP MCP 抓取回退通道。
4. **导入队列与日志**：集中查看最近抓取成功/失败记录与一键跳转阅读。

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

## 快速启动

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

---

## 目录结构

```text
folio/
├── docs/
│   ├── index.html                         # GitHub Pages 暖纸风项目介绍网页（零构建直出）
│   ├── ARCHITECTURE.md                    # 系统架构、Block AST 协议与多平台采集方案
│   ├── KNOWLEDGE_SYNTHESIS_SKILL.md       # PC 端模型提炼知识体系 Skill 规范与契约
│   └── ROADMAP.md                         # 分阶段迭代路线图
├── server/
│   └── ingest-server.mjs                  # 零依赖本地多平台抓取服务与防盗链图片代理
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
├── package.json
└── tsconfig.json
```

---

## 迭代路线图

- [x] **Phase 1**：Expo SDK 58 原生跨端原型、暖纸/羊皮/暖炭三主题、Block AST 引擎、7+2 专辑与 Diffusion RL 演进知识页
- [x] **Phase 1.5**：严肃对标 Substack 的手机端精修（Editorial 无框流、沉浸顶栏、跟手阻尼抽屉、横滑画廊、字体与触觉反馈）
- [x] **Phase 2（本地闭环）**：零依赖多平台抓取服务（微信/X/小红书/arXiv/博客 + 防盗链图片代理 + 文本快录 + 本地持久化）
- [ ] **Phase 2（批量采集）**：Chrome/Edge 极简收藏夹批量导出插件 + 可选 Cloudflare D1/R2 云同步
- [ ] **Phase 3**：落地 PC 端 Claude Code Skill `folio-synthesize`，实现按板块增量提炼知识体系与静态站点导出
- [ ] **Phase 4**：接入 Android `expo-share-intent` 系统分享静默入库 + EAS Build 打包发布
- [ ] **Phase 5**：基于预留 `mediaType: 'video'` 扩展 B 站 / YouTube / 小红书视频图文章节化精读

详细说明见 [`docs/ROADMAP.md`](./docs/ROADMAP.md)。

---

## License

MIT
