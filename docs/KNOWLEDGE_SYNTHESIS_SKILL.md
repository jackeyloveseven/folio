# PC 端知识体系提炼 Skill 规范（`folio-synthesize`）

> **落地状态（2026-12）**：Phase 3 已由本地引擎 `POST /api/synthesize` + 板块页「增量提炼」实现 App 内闭环，
> 每次结果按版本留档 `server/data/syntheses.local.json`，并支持版本历史对比与零依赖静态网页导出（见 `docs/API.md`）。
> 本文的「问题 → 改法 → 收益 → 新瓶颈」准则与数据契约仍是该接口 prompt / 输出校验的设计依据；
> 第 3、5 节描述的外部 Claude Code Skill 工作流是可选演进路线，当前 App 不依赖它。

## 1. 为什么在 PC 端通过 Skill / 模型做这件事？

手机端的核心职责是**无阻力收集 + 沉浸式阅读 + 随手划句批注**；  
而把一个板块里分散在小红书、X、公众号、论文的 10～70 篇零散内容，提炼成一套**「连续演进、图文咬合、务实少 AI 味」的个人技术知识库页面**，需要长上下文推理、跨文档对比、图表绘制与版本管理——因此由**模型驱动任务**执行（当前已落地为本地引擎 `/api/synthesize`，可选形态仍为 PC 端 Skill / 定时 CLI），生成结构化结果后同步给手机端与 PC 端阅读。

---

## 2. 内容生成硬准则（反 AI 味与图文平衡契约）

编写或调用提炼逻辑（含 `/api/synthesize` 的 prompt）时，以下规则必须作为强约束写进 Prompt：

### A. 务实、去 AI 味写作原则
- **禁用空洞套话**：严禁出现「赋能、抓手、闭环、颠覆性范式革命、总而言之、值得深思」等模板化 AI 腔。
- **按「问题 → 改法 → 收益 → 新瓶颈」组织演进脉络**：
  - 示例（Diffusion RL 板块）：不要罗列 5 篇论文各自摘要，而是写成一条连续因果链：
    1. **Flow-GRPO**：为了解决确定性 Flow ODE 没法算策略似然的问题 → 改写成 SDE 采样 + 组内相对优势 → 收益是 OCR/计数提点快 → 新瓶颈是绑定 SDE 采样器、反向似然开销大。
    2. **DiffusionNFT**：为了绕开反向 SDE 似然与采样器绑定 → 采样训练解耦，在前向 Flow Matching 损失上做正负对比更新 → 收益是兼容任意黑盒 ODE/CFG 采样器、省显存。
    3. **后续精细归因与防 Hacking 演进（如 Diffusion-ART 等脉络）**：为了解决“整图单一标量奖励把构图与纹理混为一谈、分涨画崩” → 走向时空细粒度信度分配与多奖励稳态。
- **区分事实与推测**：来源里明确给出实验证据的直接陈述；跨文章推演的判断显式标注“个人推演 / 待验证”。

### B. 图文咬合原则（不唯图、不唯字）
- **一味堆图不行，一味全盘纯文字也不行**。
- 每个核心板块的连续知识页应配备 **1～2 张高信息密度的机制/演进架构图**（SVG 矢量格式，遵循 Folio 暖纸色板 Token，确保浅色/羊皮/暖炭夜读自动适配）：
  - 架构图负责讲清「阶段关系、数据/梯度流向、方法差异」；
  - 图紧下方或分阶段卡片负责讲清「为什么这么改、具体卡点在哪、工程实操要注意什么」；
  - 两者互补不重复，图里放短句锚点，正文放关键推理与踩坑细节。

### C. 严格溯源与尊重用户笔记
- 每条核心支柱（`pillar`）必须附带 `citedDocIds`，让读者点一下角标就能跳回原始收藏文章核对上下文。
- **用户亲手划的高亮与批注优先级最高**：增量更新时，Skill 必须读取该板块下所有新增 `HighlightNote`，吸收用户的思考与困惑，**绝不能覆盖或抹掉用户手动编辑过的笔记**。

---

## 3. PC 端 Skill 工作流（触发 → 增量提炼 → 同步）

```text
触发方式（二选一）：
  ① 在 Claude Code 终端手动输入：/folio-synthesize col-rl-reward
  ② 本地定时任务：每晚 23:00 检测哪些板块新增了 ≥ 3 篇收藏或 ≥ 2 条批注

执行管线：
  Step 1 [Read]   读取本地数据仓：
                  - 当前板块已有的 synthesis.json（上一版知识脉络）
                  - 自上次提炼以来的新增 KnowledgeDocument 全文 + HighlightNote
  Step 2 [Diff]   识别增量信息：
                  - 哪些是已有结论的佐证（仅补充 citedDocIds，不啰嗦扩写）
                  - 哪些是新演进阶段或推翻旧结论的反例（更新演进链与架构图）
                  - 哪些回答了上一版的 openQuestions（划掉旧问题，提出新问题）
  Step 3 [Draw]   若演进阶段变化，更新/生成该板块的暖纸 SVG 架构图
  Step 4 [Audit]  自检：去 AI 味检查 + 引用 ID 完整性检查 + Schema 校验
  Step 5 [Write]  递增版本号（v1.2 → v1.3），写入本地库并推送同步至云端
```

---

## 4. Skill 输出数据契约（JSON Schema）

与前端 `src/domain/types.ts` 中的 `KnowledgeSynthesis` 严格对齐，PC 端产出后无需二次转换即可直接渲染为优雅的连续知识库网页：

```json
{
  "collectionId": "col-rl-reward",
  "version": "v1.3",
  "updatedAt": "2026-12-26 23:00",
  "modelLabel": "Claude Opus · folio-synthesize",
  "synthesizedDocCount": 14,
  "coreMentalModel": "2~3 句直指本质的主线判断，零套话。",
  "architectureFigureKey": "diffusion_rl_lineage",
  "architectureSvgPath": "assets/syntheses/col-rl-reward-v1.3.svg",
  "architectureCaption": "一句讲清这张图展示的核心机制演进。",
  "pillars": [
    {
      "id": "p-rl-1",
      "stageTag": "阶段一 · Flow-GRPO",
      "title": "一句话讲清本阶段做了什么关键改动",
      "summary": "2~3 句机制拆解：上一阶段卡在哪 → 本阶段改了哪一步 → 代价是什么。",
      "keyPoints": [
        "可验证的工程或数学要点（具体、克制）"
      ],
      "citedDocIds": ["doc-xhs-rl-debug", "doc-wechat-rlvr"]
    }
  ],
  "pitfalls": [
    "真实训练/工程中高频踩坑（现象 + 根因）"
  ],
  "openQuestions": [
    "目前收藏里还没完全讲透、值得下一次带着问题去读的开放问题"
  ]
}
```

---

## 5. 备选：外部 Claude Code Skill 形态（当前 App 内闭环不依赖）

若后续要把提炼能力也暴露给 PC 终端 Claude Code，只需在 `~/.claude/skills/folio-synthesize/SKILL.md`（或项目内 `.claude/skills/folio-synthesize/SKILL.md`）放置 Skill 说明，绑定以下两个本地脚本即可：
- `scripts/export-collection-bundle.ts`：导出指定 `collectionId` 的旧版 `synthesis.json` + 新增全文与高亮批注。
- `scripts/apply-synthesis.ts`：校验模型生成的 JSON 与 SVG，写入数据库并触发同步。
