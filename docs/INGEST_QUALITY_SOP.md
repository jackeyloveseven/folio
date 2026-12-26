# Folio 自动化采集与内容质量 SOP（模板与经验沉淀）

本文档沉淀了真实多平台抓取（小红书 / X / 微信 / 博客 / arXiv）过程中踩坑总结的**自动化质量标准与修复流水线**，任何批量采集或推送至 R2 前均应遵循本规范。

---

## 一、核心质量红线

1. **禁止 `Show more` 截断正文入库**
   - **原因**：X 列表页（`/i/history`、`/i/bookmarks`）对长推文与 X Article 仅渲染前几行并附带 `Show more`；若直接入库，会导致大量半截推文与退化为 `Article` 的空标题。
   - **自动化防线**：
     - 扩展 `extension/content.js` 检测到 `Show more` 或标题 `Article` 时自动标记 `truncated: true`；
     - 服务端 `ingestClip` 检测到 `truncated` / `Show more` / `Article` 时自动走 `fetchXThread`（FxTwitter API），提取完整未截断正文、`tweet.article.content.blocks`（X 长文章）、完整 `quote` 引用推文及自回复 Thread 链。
2. **英文技术文章必须生成中英双语对照（`bilingual`）**
   - **原因**：阅读器已内置逐段对照与 PC 50/50 左右分栏，但纯英文正文若不转换 `bilingual` 块，阅读体验会退化为普通纯英文长文。
   - **自动化防线**：
     - 判定标准：非双语文档中英文字母 > 80 且英文占比 > 55%；
     - 批量脚本 `npm run translate-bilingual` 与阅读器内 `POST /api/documents/:id/translate` 自动分批翻译为 `{ type: 'bilingual', en, zh }` 并补全中文副标题。
3. **小红书「卡片摘要」与「完整图文」清晰区分，防风控优先**
   - **原因**：在小红书专辑/默认收藏页高频点开详情弹窗会触发人机验证；列表页温和滚动可零风控获取全量标题、作者、封面图与带 `xsec_token` 的原链接（但仅 1 张封面）。
   - **自动化防线**：
     - 列表卡片入库自动打标 `'仅卡片摘要'`，与完整多图+正文区分；
     - 阅读任意图集时可点「AI 识别图片中的文字（`POST /api/ocr-images`）」提取图内干货，或用已登录浏览器插件单篇打开详情页点「收录当前详情页」无损升级为完整多图。
4. **R2 发布前必跑质量门禁**
   - 每次执行 `npm run publish-r2` 推送至 `https://img.jackeylove.me/folio/feed.json` 前，按顺序运行标准流水线：
     ```bash
     npm run enrich-x              # 1. 补全 X 截断推文、X Article 与完整 Quote
     npm run translate-bilingual   # 2. 为英文为主文章生成中英双语对照
     npm run audit-docs            # 3. 质量体检（确认 Show more 与未翻译英文数）
     npm run publish-r2            # 4. 免费额度预检并热更新到 Cloudflare R2
     ```
