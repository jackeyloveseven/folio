# 零 AI 额度抓取架构、脚手架选型与实战 SOP

> **核心原则**：**采集 100% 确定性脚本，AI 只留给抓完之后的纯文本精炼**。  
> **信息获取优先级**：`公开 API / JSON` → `页面内嵌 State (CDP)` → `TLS 拟真静态抓取 (curl_cffi / Scrapling)` → `本地 PP-OCRv6 识图` → `绝不看截图烧大模型额度`。

长视频笔记的离线转写与双锚点关键帧抽取方案（暂不实现代码）已独立沉淀在 **[docs/VIDEO_NOTES_BLUEPRINT.md](./VIDEO_NOTES_BLUEPRINT.md)**。

---

## 一、开源脚手架选型与本地复用清单

| 层级 | 选用方案 | 用途与选型理由 | 本机实测状态 |
|---|---|---|---|
| **多平台静态/TLS 拟真抓取** | `curl_cffi`（Chrome TLS 指纹）+ `Scrapling` + `BeautifulSoup (lxml)` | 绕过基础 TLS 指纹拦截；Scrapling 提供自适应选择器思路（注：裸装 `scrapling` 缺 `playwright_blocker`，脚本已自动回退 `curl_cffi` Chrome TLS） | ✅ 已实测（`scripts/zero-quota-fetch.py`） |
| **反检测动态浏览器** | `Patchright` / 原生 CDP（`scripts/xhs-crawl.mjs`） | 仅用于需要真实登录态的小红书/SPA 页；Node 22 原生 WebSocket 直连本机 Edge 独立 profile，零额外浏览器下载 | ✅ 已实测（小红书 99.3% 图文补全） |
| **X / Twitter 详情** | `FxTwitter` → `VxTwitter` 公开 JSON | 免登录、免 AI，完整展开 `Show more`、Quote Tweet、长推链与 **X Article `content.blocks`** | ✅ 已实测（18,170 字长文 / 910 ms） |
| **arXiv 论文** | 官方 Atom API + `ar5iv` HTML | 元数据准确 + 手机友好单栏 HTML 正文，告别双栏 PDF 缩放 | ✅ 已实测（32,732 字 + 6 图 / 2.18 s） |
| **小红书全量采集参考** | `MediaCrawler`（架构参考）+ 自研 `xhs-crawl.mjs` | 复用合法扫码登录态直读 `window.__INITIAL_STATE__.note.noteDetailMap[noteId]`，不受右栏滚动影响 | ✅ 独立 profile + 4.2–6.0s 抖动 |
| **本地零额度 OCR** | **CherryStudio 预装 PP-OCRv6 ONNX** + `rapidocr-onnxruntime` | 直接加载本机现成权重，**0 下载、0 云端额度**，CPU 单张 2–3 秒 | ✅ 已实测（详见下文） |

### 本机 CherryStudio 现成 OCR 资产（已定位）
```text
%APPDATA%\CherryStudio\Runtime\models\pp-ocrv6\
├── PP-OCRv6_medium_det.onnx
├── PP-OCRv6_medium_rec.onnx
└── ppocrv6_dict.txt
```
> **调用方式**：使用 `C:\Users\machine\.cherrystudio\bin\uv.exe` 隔离运行，不污染全局 Python / conda 环境。

---

## 二、统一脚本入口与命令

### 1. 多平台零额度抓取脚手架（`scripts/zero-quota-fetch.py`）
```bash
# 单链接测试（自动识别 X / arXiv / 公众号 / 博客 / 小红书路由）
npm run zero-fetch -- --url https://arxiv.org/abs/2505.05470

# 批量回归验证（真实 X 长文 + arXiv Flow-GRPO + Lilian Weng 博客 + 小红书路由）
npm run zero-fetch -- --batch-verify
```

### 2. 本地 CherryStudio PP-OCRv6 识图（`scripts/local-ocr.py`）
```bash
# 识别本地图片或直链图片（自动为小红书/微信域名补 Referer）
npm run local-ocr -- --image docs/assets/folio-poster.jpg
npm run local-ocr -- --image https://img.jackeylove.me/folio/media/da28f297ea41b3f49ae3.jpg

# 对 documents.json 中某篇多图笔记的前 N 张图做只读 OCR 预览
npm run local-ocr -- --doc-id <docId> --max-images 2
```

### 3. 小红书 CDP 补抓（`scripts/xhs-crawl.mjs`）
```bash
# 查看待抓队列
node scripts/xhs-crawl.mjs --dry-run

# 低频温和补抓（间隔 4.2–6.0s 随机抖动，遇验证码/登录失效立即停止）
node scripts/xhs-crawl.mjs --limit 18
node scripts/xhs-crawl.mjs --collection col-reflections --limit 18
```

### 4. X 详情批量补全与全库审查
```bash
npm run enrich-x      # 走 FxTwitter / VxTwitter 补全 Show more 与 Article
npm run audit-docs    # 审查截断、Show more、悬空标点、尾随空白与双语覆盖率
npm run publish-r2    # 增量镜像境外配图到 R2 (永久强缓存) 并发布 feed.json
```

### 5. Cloudflare Worker 云端自动抓取（`https://folio-api.jackeylove.me`）
电脑关机也能通过 Cloudflare 边缘节点直连 R2 桶自动抓 **arXiv / X / 博客 / 公众号**（小红书仍走本机 Edge CDP，绝不绕过登录/验证码）：
- Worker 源码：`workers/folio-cloud-ingest/worker.js`（零外部依赖 ES Module，绑定 R2 `FOLIO_BUCKET` → `my-public-assets` + `INGEST_TOKEN` secret）。
- 私有密钥仅保存在 Worker Secret 与本机 `server/data/cloud-worker.local.json`（已被 `.gitignore` 忽略，绝不提交进 Git）。
- **每日定时消费**：Cron `0 0 * * *`（北京时间 08:00）自动消费 `folio/queue.json` 中待抓链接（每次最多 8 篇），自动镜像境外配图至 `folio/media/`（`immutable` 强缓存）并合并写入 `folio/feed.json`。

```bash
# 公开健康检查
curl https://folio-api.jackeylove.me/health

# 立即抓取单篇/批量非视频链接并写入 R2（dryRun: true 仅测试不落库）
curl -X POST https://folio-api.jackeylove.me/api/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <INGEST_TOKEN>" \
  -d '{"url":"https://arxiv.org/abs/2505.05470","dryRun":true}'

# 追加到云端每日定时队列
curl -X POST https://folio-api.jackeylove.me/api/queue \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <INGEST_TOKEN>" \
  -d '{"urls":["https://x.com/..."]}'
```

---

## 三、真实样本实测结果（2026-12-29）

| 平台 / 任务 | 样本 | 通道 | 耗时 | 产出 | 精排评分 |
|---|---|---|---:|---|---:|
| **X Article 长文** | `x.com/ali_taha/status/2081762065392541951` | `fxtwitter`（解析 `content.blocks` + `media_entities`） | `971 ms` | `135` 块 / **16,954 字** / **21 张内嵌原图**（`callout`/`code`/`figure`/`heading`/`quote`） | **100 / 100** ✅ |
| **X Thread (1/8)** | `x.com/Haojun_Zhao14/status/2133241557436482011` | `fxtwitter`（向上父链回溯） | `851 ms` | `2` 块（自动告警 `partial_thread_1_of_N`：FxTwitter 无法向下拉子回复） | **96 / 100** ⚠️ |
| **arXiv 论文** | `arxiv.org/abs/2505.05470`（Flow-GRPO） | Atom API + `ar5iv` (`curl_cffi` Chrome TLS) | `2,164 ms` | `157` 块 / **32,052 字** / **30 个公式** / **5 个表格** / **6 张图** | **100 / 100** ✅ |
| **海外技术博客** | `lilianweng.github.io/.../reward-hacking/` | `curl_cffi` Chrome TLS | `1,000 ms` | `130` 块 / **28,346 字** / **24 张绝对路径图**（剔除 TOC/References） | **100 / 100** ✅ |
| **纯 PPT 小红书 × 10** | 10 篇最高密度纯图帖（共 **118 张幻灯片**） | `xhs-crawl.mjs` 刷新直链 + `unlock-xhs-ppt.py`（CherryStudio `PP-OCRv6`） | 约 7 min | **118/118 成功（0 失败）** / **51,305 OCR 字** / WebP 仅 **14.10 MB** 永久托管 R2 | ✅ 已图文混排 |

---

## 三点五、精排对比中发现并固化的关键规则

1. **ar5iv 正文误过滤坑**：`<article class="ltx_document ltx_authors_1line">` 的类名包含 `ltx_authors` 子串，正则 `find_parent` 会误杀整篇正文；必须改用**精确类名集合匹配** `{"ltx_bibliography", "ltx_abstract", "ltx_authors"}`。
2. **X Article 与 Thread 的平台边界**：
   - X Article 必须解析 `article.content.blocks` + `entityMap` + `media_entities` 才能拿全正文与内嵌配图（修复前仅 237 字预览 → 修复后 135 块 16,954 字 + 21 图）。
   - FxTwitter 只能沿 `replying_to_status` **向上**回溯父推，无法从首条 `1/8` **向下**抓取作者自回复；脚本已自动输出 `partial_thread_1_of_N` 告警，后续补抓应走已登录浏览器插件。
3. **arXiv / 博客结尾悬空标点清理**：自动剔除尾部无后续公式/内容承接的悬空引导段（如以 `:`/`；` 结尾的短段），并停在 `References` / `Bibliography` / `Acknowledgements` 之前。
4. **小红书 `xhs-crawl.mjs` 模板字符串正则转义坑**：原 `EXTRACT` 模板字符串内的 `/https?:\\?\/\\?\//` 被提前闭合，导致 `SyntaxError: Invalid regular expression flags` 并被 `.catch(() => null)` 伪装成“登录失效”；现已改为零正则字符串拼接并把 `extractError` 如实打印。
5. **小红书图片必须当场处理**：签名 URL 约 2 天后即返回 `403`；用 `scripts/unlock-xhs-ppt.py` 在刷新直链后立刻完成 **下载 → WebP(≤1440px, q=82) → 本机 PP-OCRv6 → `figure`+`callout` 图文混排 → 上传 R2 `folio/media/`（`immutable`）**，一劳永逸。

---

## 四、踩坑经验与风控红线

1. **小红书图片 URL 会过期（本次实测 2 天即 403）**：
   - **对策**：必须在抓到笔记的**当场**（URL 仍有效时）立刻二选一：① 跑本地 `PP-OCRv6` 把图里文字转成永久文本落盘；② 压缩为 WebP 镜像进 R2 `folio/media/`（须严守 10 GB 免费上限与 9 GB 预检红线）。
2. **X Article 不能只读 `preview_text`**：
   - FxTwitter 返回的 `tweet.article.content.blocks` 才是全文，修完后字符数从 237 暴涨至 18,170。
3. **博客正文提取禁止盲目取第一个 `<h1>`**：
   - 很多静态博客（如 Hugo / Lil'Log）目录或侧栏里也有 `<h1>`，需按 `h1.post-title` → `article header h1` → `<title>` 优先级定位。
4. **PowerShell 下 `npm run script -- --flag` 可能吞参数**：
   - 调试带 `--dry-run` 等参数时，优先直接执行 `node scripts/xhs-crawl.mjs --dry-run`。
5. **合规与风控红线（绝不突破）**：
   - 严禁绕过验证码、滑块、登录墙或反爬挑战；遇到 `461` / 验证码 / 登录失效**立即熔断并保存已抓断点**，交由人工处理。
   - 小红书逐篇访问保持 `4.2–6.0s` 随机抖动，单批控制数量。

## 五、什么时候才需要花 AI 额度？
抓取、去重、截断审计、多图 OCR 全部 **0 AI 额度**。只有最后一步——**英文长文双语精译、跨文档综述、知识体系演进脉络（`POST /api/synthesize`）**——才交给大模型，而且只传清洗后的纯文本。
