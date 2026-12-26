# Folio 本地引擎 API 参考

`server/ingest-server.mjs` 是零依赖 Node 22 HTTP 服务，默认监听 `http://0.0.0.0:8787`。
桌面端 `dist/` 前端由同一进程同源托管，浏览器插件、Expo App 与命令行都走同一套接口。

## 通用约定

- 所有 JSON 响应带 `Access-Control-Allow-Origin: *`；`OPTIONS` 预检返回 204。
- 错误统一为 `{ "error": "<可操作的中文提示>" }`，业务拒绝常见状态码：`400` 参数错误、`413` 过大、`422` 抓取/提炼/导出失败、`502` AI 上游失败。
- 请求体为 JSON；`readJsonBody` 按接口限制 64KB / 512KB / 1MB / 8MB / 12MB / 14MB 不等。
- 服务端所有外网请求经 `fetchWithTimeout` 带超时；前端主要客户端函数各自带 `AbortController` 超时（见第八节）。
- 涉及凭据的接口只写本机文件、不回显密钥；`/api/health` 的 `ai.hasKey` / `reader.hasKey` 只返回布尔值。

## 一、引擎状态与配置

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/health` | — | `{ ok, count, port, sources, ai, reader, imageCache }` | `sources` 为脱敏后的三平台 + MCP 状态；`ai` 为 `{ baseUrl, model, hasKey, configured, workingModel }`；`reader` 为 `{ enabled, baseUrl, hasKey, lastError }`；`imageCache` 为离线图片缓存统计 |
| GET | `/api/sources/status` | — | `{ sources }` | 同上，仅来源状态 |
| POST | `/api/sources/config` | `{ target: 'mcp' \| 'xiaohongshu' \| 'x_thread' \| 'wechat', enabled?, providerName?, endpointUrl?, preferMcpForWeb?, mode?, accountHint?, cookie?, bearerToken?, rssUrls?, userId?, disconnect? }` | `{ ok, sources }` | 写入 `sources.local.json`；`disconnect:true` 清除该平台凭据；`x_thread` 支持 `bearerToken`/`cookie`，`wechat` 支持 `rssUrls`/`cookie` |
| POST | `/api/sources/test` | `{ target: 'xiaohongshu' \| 'x_thread' \| 'wechat' }` | `{ ok, message, userId?, accountHint?, sources }` | 实测三平台连通性（小红书 `user/me`、X API v2 `users/me` 或 FxTwitter、微信 RSS/连通性） |
| POST | `/api/sources/sync` | `{ platform: 'xiaohongshu' \| 'x_thread' \| 'wechat', limit?, collectionId? }` | `{ ok, platform, fetched, added, skipped, documents, errors, message }` | 真正拉取本人收藏/书签/公众号 RSS，去重后并发洗版入库 |
| GET | `/api/synthesis-history` | `?collectionId=<id>` | `{ versions, initialized }` | 板块提炼版本历史（最多 12 版） |

## 二、收录与文档

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/documents` | — | `{ documents }` | 全部已入库 `KnowledgeDocument[]` |
| GET | `/api/documents/urls` | — | `{ urls, xhsNoteIds, xStatusIds, count }` | 轻量去重索引，供浏览器插件增量同步跳过已入库内容 |
| PATCH | `/api/documents/:id` | `{ collectionId?, title?, tags?, status?, progress? }` | `{ ok, document }` | 修改已入库文档的所属专辑、标题或状态 |
| DELETE | `/api/documents/:id` | — | `{ ok, id, count }` | 从 `documents.json` 删除指定文档并清理阅读进度 |
| POST | `/api/documents/:id/translate` | — | `{ ok, document }` | 调用 AI 将英文段落原地升级为 `bilingual` 中英对照块并持久化 |
| POST | `/api/ocr-images` | `{ docId }` | `{ ok, document, model }` | 调用多模态 AI 识别文章图片中的文字并追加转录段落 |
| POST | `/api/ingest` | `{ urls: string[] \| url: string, collectionId? }` | `{ documents, errors, elapsedMs }` | 去重后以并发池（限 3）抓取，单次上限 20；逐条回报错误；全部失败返回 422 |
| POST | `/api/ingest-text` | `{ title?, url?, rawText, source?, collectionId? }` | `{ document }` | 文本/口令快录；无 URL 时生成唯一 `https://folio.local/clip/<docId>` |
| POST | `/api/ingest-clip` | `{ url, platform, title, subtitle?, author?, authorHandle?, text?, html?, images?, collectionId? }` | `{ document }` | 浏览器插件（已登录态页面）结构化收录 |
| POST | `/api/ingest-clips` | `{ clips: ClipPayload[], collectionId? }` | `{ documents, errors }` | 浏览器插件批量结构化收录（单批上限 50，扩展自动分批流式提交，无总量上限） |
| POST | `/api/ingest-pdf` | `{ fileName, base64Data, title?, collectionId? }` | `{ document }` | 本地 PDF 文本流解压流体化重排，单文件上限约 8MB |

**抓取通道顺序**：`detectSource` 分流微信 / X（FxTwitter → VxTwitter 备用、Thread 自回复链拼接）/ 小红书（`__INITIAL_STATE__` → 登录墙报错）/ arXiv（官方 API + ar5iv）/ 通用博客（直抓 → 可选 MCP 优先 → 直抓块数不足时 MCP 回退 → Jina Reader 回退）。入库前统一经 `assertUsableExtraction` 质量闸门，验证码页/登录墙/空正文一律拒绝落盘。

## 三、阅读状态与日志

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/state` | — | `{ initialized, notes, progress, updatedAt? }` | 高亮批注 + 每篇 `{ progress, status }`；前端启动恢复 |
| POST | `/api/state` | `{ notes, progress }` | `{ ok, updatedAt }` | 字段裁剪、500 条上限，防抖 700ms 回写 |
| GET | `/api/logs` | — | `{ logs }` | 最近 30 条导入明细 |
| POST | `/api/logs` | 单条 `IngestLogEntry` | `{ ok, log }` | 枚举/长度校验、按 id 幂等 |

## 四、AI 伴读与知识体系

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| POST | `/api/ask` | `{ question, excerpt, docTitle, history? }` | `{ answer, model, via }` | 选中段落 + 最近 6 轮对话 → OpenAI 兼容 `chat/completions`；候选模型自动回退并缓存成功者 |
| POST | `/api/synthesize` | `{ collectionId, collectionName, collectionDescription?, previousVersion?, documents, notes? }` | `{ synthesis, model, versions, via }` | 严格 JSON 输出（核心心智模型 / 演进 pillars / 踩坑 / 开放问题），截断 JSON 修补 + 一次重试；成功结果按版本留档 |
| POST | `/api/export` | `{ collectionId, collectionName, collectionDescription?, synthesis?, documents }` | `{ ok, filename, relativePath, url }` | 生成零依赖单文件暖纸风 HTML 落盘 `exports/` |
| POST | `/api/publish-r2` | — | `{ ok, url, count, bytes, bucketUsedMB }` | 免费额度预检后将脱敏 `feed.json` 推送至 Cloudflare R2（`https://img.jackeylove.me/folio/feed.json`）供手机端热更新 |
| GET | `/api/export-file` | `?name=<filename>` | `text/html` | 文件名白名单 `folio-[\w-]+\.html`，防目录穿越 |

## 五、图片代理与缓存

| 方法 | 路径 | 请求 | 响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/image-proxy` | `?url=<http(s) URL>` | 图片二进制 | 自动补微信/小红书 Referer；拒绝内网地址与 >12MB 图片；响应头 `X-Folio-Cache: MISS\|HIT\|BYPASS` |
| GET | `/api/image-cache/status` | — | `{ count, bytes, limitBytes }` | 缓存统计（预算 200MB，只增不删） |

## 六、环境变量（全部可选）

| 变量 | 默认值 | 作用 |
|---|---|---|
| `FOLIO_PORT` | `8787` | 监听端口 |
| `FOLIO_FETCH_TIMEOUT_MS` | `18000` | 通用外网抓取超时 |
| `FOLIO_IMAGE_TIMEOUT_MS` | `15000` | 图片代理上游超时 |
| `FOLIO_JINA_READER` | 启用（设 `0` 关闭） | Jina/Reader 兜底通道开关 |
| `FOLIO_JINA_BASE_URL` | `https://r.jina.ai` | 可换自建 Reader 端点 |
| `FOLIO_JINA_KEY` | 空 | Reader Bearer 密钥（不回显） |
| `FOLIO_AI_BASE_URL` | `http://127.0.0.1:3425/v1` | OpenAI 兼容 AI 端点 |
| `FOLIO_AI_MODEL` | `clinepass/cline-pass/deepseek-v4.1-flash` | 首选模型（失败自动回退 `/models` 候选） |
| `FOLIO_AI_KEY` / `MAGPIE_GATEWAY_KEY` | 空 | AI Bearer 密钥（不回显） |
| `FOLIO_AI_TIMEOUT_MS` | `60000` | 单次 AI 上游超时上限 |
| `FOLIO_AI_FALLBACK` | 启用（设 `0` 关闭） | `/models` 动态候选与成功模型缓存 |
| `FOLIO_IMAGE_CACHE_LIMIT`（预留） | — | 当前缓存上限由代码常量 `IMAGE_CACHE_LIMIT_BYTES` 固定为 200MB |
| `FOLIO_JINA_KEY` / `FOLIO_AI_KEY` | — | 密钥只从环境变量读取，绝不写入日志或 API 响应 |

> 说明：表中 `FOLIO_IMAGE_CACHE_LIMIT` 仅为预留说明，当前代码未提供该变量；其余 12 个 `FOLIO_*` 变量与 `MAGPIE_GATEWAY_KEY` 均在 `ingest-server.mjs` 头部读取。

## 七、本机数据文件

| 路径 | 内容 | 是否 gitignore |
|---|---|---|
| `server/data/documents.json` | 全部收录正文 | 是 |
| `server/data/sources.local.json` | 平台登录态与 MCP 配置 | 是 |
| `server/data/app-state.local.json` | 高亮批注与阅读进度 | 是 |
| `server/data/ingest-logs.local.json` | 导入明细日志 | 是 |
| `server/data/syntheses.local.json` | 板块提炼版本历史 | 是 |
| `server/data/ai-model.local.json` | 上次成功的 AI 模型缓存 | 是 |
| `server/data/image-cache/` | 图片代理缓存（hash 命名） | 是 |
| `dist/` | 桌面端 Web 构建产物（同源托管） | 是 |
| `exports/` | 导出的单文件静态知识页 | 是 |
| `backups/` | 各轮改动前备份与验证样本 | 是 |

## 八、前端客户端对应（`src/services/ingestClient.ts`）

`checkIngestServer`、`fetchPersistedDocuments`、`savePlatformSourceConfig`、`testPlatformSourceConnection`、`syncPlatformViaServer`、`saveMcpBridgeConfig`、
`updateDocumentViaServer`、`deleteDocumentViaServer`、
`ingestUrlsViaServer`（120s）、`ingestRawTextViaServer`（30s）、`ingestPdfViaServer`（60s）、
`askCompanionViaServer`（70s）、`synthesizeCollectionViaServer`（90s）、`exportCollectionViaServer`、
`fetchSynthesisHistory`、`fetchAppState` / `saveAppState`、`fetchIngestLogs` / `saveIngestLog`。

## 九、快速验证（复制即用）

```bash
# 1. 引擎与就绪状态（含 sources / ai / reader）
curl -s http://127.0.0.1:8787/api/health

# 2. 文本快录（无需外网，验证落盘与质量闸门）
curl -s -X POST http://127.0.0.1:8787/api/ingest-text \
  -H "Content-Type: application/json" \
  -d '{"title":"快录示例","rawText":"第一段：把纯文字笔记洗版成暖纸专栏。第二段：由本地引擎统一转成原生内容块并归入专辑。","source":"wechat"}'

# 3. 真实链接批量导入（并发池，去重后最多 20 条）
curl -s -X POST http://127.0.0.1:8787/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"urls":["https://arxiv.org/abs/2505.05470"]}'

# 4. 图片缓存命中状态与导出文件目录
curl -s http://127.0.0.1:8787/api/image-cache/status
```

Windows PowerShell 等价写法：`Invoke-RestMethod http://127.0.0.1:8787/api/health`；
POST 用 `Invoke-RestMethod -Method Post -ContentType 'application/json' -Body '<JSON>'`。
以上 1、4 为只读探测，2、3 会写入 `server/data/`（均为本机 gitignore 数据）。
