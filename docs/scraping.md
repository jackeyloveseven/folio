# 零 AI 额度抓取 SOP（小红书 / X / 视频）

> 原则：**抓取靠确定性脚本，AI 只用于抓完之后的整理**。结构化数据来自页面自己的 state / 公开 API，不看截图。

## 小红书（`scripts/xhs-crawl.mjs`）
1. 一次性：`npm run xhs-crawl -- --dry-run` 看队列；首次真实运行会拉起一个**独立 profile** 的 Edge（`server/data/edge-profile`，已被 gitignore），你在窗口里**扫码登录一次**，之后复用。
2. 日常：`npm run xhs-crawl -- --limit 18`（可加 `--collection col-reflections`）。
   - 逐篇 `Page.navigate`，间隔 4.2–6.0s；读取 `__INITIAL_STATE__.note.noteDetailMap[noteId]`：`desc`（全文，不受右栏滚动影响）、`imageList`（全部图）、`video`（时长/流地址）、`user.nickname`、`tagList`。
   - 自动调用 `apply-xhs-batch.mjs` 入库；队列由 `documents.json` 里的「仅卡片摘要」标签决定，天然可断点续跑。
3. 红线：出现验证码 / 461 / 登录失效 → 立即停止并保存已抓部分，**不绕过**，人工处理后再跑。
4. 页面改版时只需改脚本里 `EXTRACT` 一处。

## X / Twitter
- 详情补全：`npm run enrich-x`（走 fxtwitter / vxtwitter 公开 JSON，无需登录、无需 AI；Article 的图片 / 代码块 / 引用已支持）。
- 新增书签发现：用 `extension/`（浏览器扩展，读你已登录页面的 DOM），再交给 `/api/ingest-clips`。

## 视频笔记
1. `npm run xhs-crawl -- --limit 18 --download-video`：视频笔记同时缓存 `server/data/video-cache/<noteId>.mp4`（CDN 直链，带 Referer，上限默认 300MB）。
2. `npm run xhs-transcribe`：ffmpeg 抽 16k 单声道音轨 → 本地 `whisper-ctranslate2`（faster-whisper，CPU 可跑）→ 文本写回文档并置 `transcriptStatus: ready`。
   - 一次性依赖：`winget install Gyan.FFmpeg`、`pip install whisper-ctranslate2`。
3. 进阶（可选，仍不耗云端额度）：`ffmpeg -vf fps=1/5` 抽关键帧 → 本地 OCR（RapidOCR / PaddleOCR）补画面里的字幕与公式。
4. 流地址带签名会过期，所以下载放在抓取同一次运行里完成。

## 什么时候才用 AI
翻译（英文原文双语）、跨文档综述、知识演化脉络——这些是「理解类」任务，抓取阶段不需要。
