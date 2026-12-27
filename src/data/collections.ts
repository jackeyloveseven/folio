import { CollectionCategory, KnowledgeSynthesis } from '@/domain/types';

export const USER_COLLECTIONS: CollectionCategory[] = [
  {
    id: 'col-concepts',
    name: '必备概念',
    group: 'study',
    description: '算法工程师基本功、多模态基模工程习惯、可视化与上下文管理底层心法',
    locked: true,
    xhsCountHint: 35,
    accentHex: '#C96442',
    previewTitles: [
      '算法工程师的基本功（持续更新）',
      '多模态基模团队实习感悟与工程习惯',
      '为什么校招生都不喜欢写可视化？',
    ],
  },
  {
    id: 'col-rl-reward',
    name: 'RL & Reward',
    group: 'study',
    description: 'RLVR 可验证奖励、GRPO / 流式强化范式、Advantage 与训练不涨分排查',
    locked: true,
    xhsCountHint: 23,
    accentHex: '#B25538',
    previewTitles: [
      'RL 训练死活不涨分？别再甩锅数据了',
      '流式 GRPO 强化范式研究与后续',
      '后训练范式从 SFT 走向可验证奖励 RLVR',
    ],
  },
  {
    id: 'col-opd',
    name: 'OPD-LIKE',
    group: 'study',
    description: '后训练重心从纯 RL 转向 On-Policy Distillation 与在线教师蒸馏范式',
    locked: true,
    xhsCountHint: 11,
    accentHex: '#8E5A45',
    previewTitles: [
      '后训练的重心为何正从 RL 转向 On-Policy Distillation',
      'On-Policy 蒸馏如何缓解分布漂移与熵坍塌',
    ],
  },
  {
    id: 'col-interp',
    name: '可解释性',
    group: 'study',
    description: '表征对齐、SigLIP2 vs CLIP 基线选择、注意力机制与 Token 重要性剖析',
    locked: true,
    xhsCountHint: 22,
    accentHex: '#5B7065',
    previewTitles: [
      '注意力分数不等于 Token 重要性',
      'SigLIP2 这么强，为何社区基线仍常用 5 年前的 CLIP？',
      'ICML 大模型 Insights 与 DNN/人脑表征对比',
    ],
  },
  {
    id: 'col-ideas-tools',
    name: '小想法新工具',
    group: 'study',
    description: '统一模型原生反思、Agent Loop、MCP、NEPA 生图等前沿工具与灵感',
    locked: true,
    xhsCountHint: 72,
    accentHex: '#4A6B8A',
    previewTitles: [
      '从 LLM Wrapper 到真正的自主 Agent Loop',
      'Building Effective Agents：工程实践指南',
      '统一模型的原生反思与 Claude 形状的科学',
    ],
  },
  {
    id: 'col-drawing',
    name: '绘图',
    group: 'study',
    description: '视觉审美参考、信息图排版、3D 构图与 ASCII 艺术开源视觉工具',
    locked: true,
    xhsCountHint: 29,
    accentHex: '#9C6B3B',
    previewTitles: [
      'ASCII 艺术库开源与极简视觉表达',
      '信息图与科研配图的层次感构建',
    ],
  },
  {
    id: 'col-frontend',
    name: '前端',
    group: 'study',
    description: '高质感网页与 App 界面设计、停止纯写死、设计系统与交互微动效',
    locked: false,
    xhsCountHint: 28,
    accentHex: '#6C5F8D',
    previewTitles: [
      '停止纯写死：用 Token 与版式节奏做出 Claude 暖纸质感',
      '做网页超好看的核心秘诀：留白与字体阶梯',
    ],
  },
  {
    id: 'col-ai-dev',
    name: 'ai开发',
    group: 'study',
    description: 'AI 编程工作流、Agent 开发实战与系统工程技巧',
    locked: true,
    xhsCountHint: 2,
    accentHex: '#3E6B6B',
    previewTitles: ['AI Coding 工程实践', 'Agent 工具链搭建'],
  },
  {
    id: 'col-interview',
    name: '面经',
    group: 'study',
    description: '大模型 / 多模态算法岗面试真题、八股拆解与复盘记录',
    locked: true,
    xhsCountHint: 3,
    accentHex: '#7A596E',
    previewTitles: ['算法岗面试复盘', '多模态高频考题梳理'],
  },
  {
    id: 'col-reflections',
    name: '随想与经验',
    group: 'study',
    description: '默认收藏中抽出的跨领域随想、工程心得、成长复盘与方法论笔记',
    locked: false,
    xhsCountHint: 164,
    accentHex: '#8C6D46',
    previewTitles: [
      '大模型与算法工程一线实践随想',
      '工作流复盘与个人成长经验记录',
    ],
  },
  {
    id: 'col-eat',
    name: 'eat',
    group: 'life',
    description: '城市探店与好吃的收藏清单（独立于学习主线，按需翻看）',
    locked: false,
    xhsCountHint: 4,
    accentHex: '#B87A4B',
    previewTitles: ['北京高分韩式大排档', '周末轻食与饮品灵感'],
  },
  {
    id: 'col-nice-places',
    name: '美好地',
    group: 'life',
    description: '日常小物、粤语趣词、折纸飞机与值得记住的生活片段',
    locked: true,
    xhsCountHint: 4,
    accentHex: '#6F8070',
    previewTitles: ['折纸飞机与生活细节', '日常好玩的粤语表达收藏'],
  },
];

export const INITIAL_SYNTHESES: Record<string, KnowledgeSynthesis> = {
  'col-rl-reward': {
    collectionId: 'col-rl-reward',
    version: 'v1.2',
    updatedAt: '昨天 23:40 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 3,
    coreMentalModel:
      'Diffusion / Flow 模型的 RL 后训练，整条演进主线其实就围着两个具体工程难题打转：① 确定性 ODE 采样没法直接算策略似然和做探索；② 沿反向多步去噪算梯度方差大、显存重，且一旦奖励器有漏洞，画面质感会迅速崩成“过饱和塑料味”。',
    architectureFigureKey: 'diffusion_rl_lineage',
    architectureCaption:
      'Diffusion RL 演进主线：从改采样器凑出策略梯度的 Flow-GRPO，到直接在前向加噪流做正负对比的 DiffusionNFT，再到更细粒度奖励归因与防 Hacking 演进。',
    pillars: [
      {
        id: 'p-rl-1',
        stageTag: '阶段一 · Flow-GRPO',
        title: '把确定性 Flow 改写成 SDE，首次把 GRPO 跑通在流匹配生图上',
        summary:
          'Rectified Flow 默认是确定性 ODE，不能像 LLM 那样对每个 token 算 log p(a|s)。Flow-GRPO 的核心做法是把 ODE 等价改写成带噪声项的 SDE，让同一步去噪变成高斯转移分布，从而对同一 prompt 采样 G 张图、算组内相对优势（Advantage），照搬 GRPO 更新。',
        keyPoints: [
          '优点很直接：不依赖额外 Critic 网络，在文字渲染（OCR）、计数、排版对齐等有明确可验证奖励的任务上提点极快。',
          '卡点同样明显：强绑定特定 SDE 采样器，无法直接复用高阶加速 ODE 求解器；反向每一步都要留存轨迹算似然，训练步数一长，吞吐和稳定性都很吃力。',
          '工程实操必须盯紧 Effective Group Ratio——同一 prompt 采出的 G 张图如果全对或全错，组内优势直接为 0，这一步算力纯空转。',
        ],
        citedDocIds: ['doc-xhs-rl-debug', 'doc-wechat-rlvr'],
      },
      {
        id: 'p-rl-2',
        stageTag: '阶段二 · DiffusionNFT',
        title: '绕开反向 SDE 似然估计，直接在前向加噪 Flow Matching 损失上做优化',
        summary:
          '既然反向去噪链算似然既贵又限死采样器，DiffusionNFT（Negative-aware Fine-Tuning）换了条路：采样阶段爱用什么高阶黑盒 ODE / CFG 采样器都行；拿到图和奖励分后，把高分样本与低分样本映射成隐式的正/负方向，直接在标准前向 Flow Matching 目标上做对比式更新。',
        keyPoints: [
          '最务实的收益：采样与训练彻底解耦，训练阶段不需要反传整条去噪链，显存和单步耗时明显下降，也天然兼容 CFG。',
          '关键机制细节：它不是简单把高分图拿来做 SFT（那样会迅速模式坍塌），而是显式利用低分负样本构造推离方向，把“往哪走”和“别往哪走”同时写进速度场预测里。',
        ],
        citedDocIds: ['doc-xhs-rl-debug', 'doc-arxiv-ttc'],
      },
      {
        id: 'p-rl-3',
        stageTag: '阶段三 · 精细归因与 Reward 防作弊演进',
        title: '从“整张图一个标量分”走向时空细粒度分配与多奖励稳态（如 Diffusion-ART 等后续脉络）',
        summary:
          '跑通前两阶段后，实际落地里最大的坑不再是“训不动”，而是“分涨了但人眼看变丑了”。后续工作（含各类区域/时间步归因、奖励解耦与自适应参考约束）都在解决同一个问题：别让整图一个标量把构图、光影和文字混为一谈。',
        keyPoints: [
          '时间步分工不同：高噪早期定构图和主体结构，低噪后期修纹理和细节，把同一个标量奖励均匀砸到所有时间步上，经常把后期画质毁掉。',
          '多奖励（OCR + 美学 + 语义对齐）不能只做静态加权求和，需要监控分项退化，并在必要时结合 On-Policy Distillation 把基础画质锚住。',
        ],
        citedDocIds: ['doc-wechat-rlvr', 'doc-xhs-opd'],
      },
    ],
    pitfalls: [
      '只看平均 Reward 曲线上涨不看真实出图画廊：单靠 OCR 或 CLIP 分数拉高，300 步之后画面极易出现锐化过度、文字贴纸感。',
      '忽视 Reward 服务本身的数据契约：输入分辨率缩放不一致、OCR 正则判错、超时返回 0 分，都会让模型学出一堆奇怪的偏置。',
      'Prompt 难度分布没做过滤：把模型本来就 100% 画对或 0% 画对的 prompt 塞进 batch，一半以上 GPU 时间花在零方差组上。',
    ],
    openQuestions: [
      '在 DiffusionNFT 这类前向流优化框架里，负样本权重和在线陈旧度（off-policy staleness）的稳定边界具体在哪？',
      '针对图文编辑（Image-Edit）任务，如何把“局部改对”和“未编辑区域零漂移”做成低成本可验证奖励？',
    ],
  },
  'col-opd': {
    collectionId: 'col-opd',
    version: 'v1.0',
    updatedAt: '2 天前 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 1,
    coreMentalModel:
      'On-Policy Distillation（OPD）把 RL 的「在学生自己的分布上采样」与蒸馏的「密集 Token 级教师监督」结合在一起，用远低于纯 RL 的方差解决离线 SFT 的曝光偏差（Exposure Bias）。',
    pillars: [
      {
        id: 'p-opd-1',
        title: '1. 为什么离线 SFT 会漂移，而纯 RL 又太稀疏？',
        summary:
          '离线 SFT 只教模型在“标准前缀”下怎么接词，一旦推理时自己走歪一步就彻底失控；纯 RL 只在结尾给一个 0/1 标量，信用分配极慢。',
        keyPoints: [
          'OPD 让学生模型自己 rollout 生成轨迹，再让强教师在学生走出的每一步上给出反向 KL / Logit 指导。',
          '本质上是把“结果级稀疏奖励”升级成“每一步都有密集梯度的纠偏信号”。',
        ],
        citedDocIds: ['doc-xhs-opd'],
      },
      {
        id: 'p-opd-2',
        title: '2. OPD 与 RLVR 的互补边界',
        summary:
          '当已经存在明显更强的 Teacher 模型时，OPD 的样本效率远高于从零 RL；当要突破 Teacher 上限时，仍需 RLVR 自我探索。',
        keyPoints: [
          '蒸馏小模型 / 端侧模型：优先 OPD，收敛稳且保住多样性。',
          '前沿大模型冲天花板：RLVR 探索新能力，再用 OPD 把能力高效压回更小更快版本。',
        ],
        citedDocIds: ['doc-xhs-opd', 'doc-wechat-rlvr'],
      },
    ],
    pitfalls: [
      '直接拿离线静态教师轨迹做 SFT，误以为等同于 On-Policy Distillation。',
      '忽视教师与学生词表/模板对齐，导致每一步 KL 计算出现系统性偏移。',
    ],
    openQuestions: [
      '多模态生图/扩散模型中，如何低成本构造类似 LLM 的 On-Policy 逐步蒸馏目标？',
    ],
  },
  'col-interp': {
    collectionId: 'col-interp',
    version: 'v1.1',
    updatedAt: '3 天前 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 1,
    coreMentalModel:
      '不要把“直观好看的中间变量”直接等同于因果机制：注意力权重高不代表该 Token 对输出最关键，榜单指标更高也不自动意味着适合当社区统一基线。',
    pillars: [
      {
        id: 'p-int-1',
        title: '1. 注意力分数 ≠ Token 重要性',
        summary:
          'Attention Sink（如句首 BOS 或标点）常吸收大量注意力权重作为“概率垃圾桶”，真正决定语义的是 Value 向量范数与残差流里的因果贡献。',
        keyPoints: [
          '判断某个 Token 是否真重要，应结合 Value-weighted attention、梯度归因或直接做 Causal Intervention（消融干预）。',
          '做 KV Cache 压缩时，简单按 Raw Attention Score 丢弃容易误伤低注意力但高信息密度的实体 Token。',
        ],
        citedDocIds: ['doc-xhs-interp'],
      },
      {
        id: 'p-int-2',
        title: '2. 为什么社区基线仍大量沿用 5 年前的 CLIP 而非 SigLIP2？',
        summary:
          '科研基线的核心价值是「可比性、生态惯性与控制变量」，而非单点刷榜最强。',
        keyPoints: [
          '大量下游评测、旧论文对照表与开源权重都建立在 CLIP 特征空间上，换底座会导致无法和历史工作公平对比。',
          '但工程落地与自研闭源多模态模型时，SigLIP2 的细粒度定位与高分辨率表征优势值得直接采用。',
        ],
        citedDocIds: ['doc-xhs-interp'],
      },
    ],
    pitfalls: [
      '仅凭一张漂亮的热力图下因果结论，不做反事实消融验证。',
    ],
    openQuestions: [
      '测试时扩展（Test-Time Compute）涌现出的“反思 Token”在内部残差流里是否对应特定电路？',
    ],
  },
  'col-concepts': {
    collectionId: 'col-concepts',
    version: 'v1.0',
    updatedAt: '今天 10:05 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 1,
    coreMentalModel:
      '顶级算法与 AI 工程师的共通基本功只有两件事：极致的「信噪比控制」（上下文裁剪、最小复现）与「眼见为实的可视化习惯」（绝不盲信单一标量指标）。',
    pillars: [
      {
        id: 'p-con-1',
        title: '1. 上下文工程：把窗口当手术台而非垃圾桶',
        summary:
          '先索引定位再局部读取、把中间结论外置成短 Markdown 计划、果断换新会话保持低熵状态。',
        keyPoints: [
          '每塞入 10k 无关日志，关键指令的注意力权重就被稀释一分。',
          '将长期规则沉淀到项目级文档，避免每轮重复口述。',
        ],
        citedDocIds: ['doc-xhs-context'],
      },
    ],
    pitfalls: [
      '只盯 loss 曲线不看真实 Bad Case 可视化，模型学偏一周都浑然不觉。',
    ],
    openQuestions: [
      '如何建立一套 5 分钟就能跑完的个人实验可视化与样本抽检模板？',
    ],
  },
  'col-ideas-tools': {
    collectionId: 'col-ideas-tools',
    version: 'v1.0',
    updatedAt: '昨天 21:10 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 2,
    coreMentalModel:
      '能长期跑在生产里的 AI 工具都极其克制：90% 用确定性 Workflow 组合，剩下 10% 开放任务靠「简洁单循环 + 高质量 ACI 工具 + 客观验证闭环」。',
    pillars: [
      {
        id: 'p-tool-1',
        title: '1. 单循环 + 客观验证 > 复杂多角色框架',
        summary:
          '自然语言在多个 Agent 间来回转述会造成传话衰减；先把工具定义（ACI）与自动验证做扎实。',
        keyPoints: [
          '把报错改写为“下一步可操作的修正提示”，比写 500 字警告 prompt 更有效。',
          '优先用路由/并行/汇总等确定性编排，仅在步数不可预知时才放权给自主循环。',
        ],
        citedDocIds: ['doc-x-agent-loop', 'doc-blog-effective-agents'],
      },
    ],
    pitfalls: [
      '为了炫技一上来堆 5 个 Agent 角色，调试和延迟双双失控。',
    ],
    openQuestions: [
      '个人知识库里，如何把 PC 端定时提炼的 Skill 和移动端轻阅读做到无感同步？',
    ],
  },
  'col-frontend': {
    collectionId: 'col-frontend',
    version: 'v1.0',
    updatedAt: '2 天前 · PC 端 Skill 提炼',
    modelLabel: 'Claude Opus · folio-synthesize skill',
    synthesizedDocCount: 1,
    coreMentalModel:
      '高级界面质感（Claude / Substack / Notion）不是靠复杂特效堆出来的，而是「停止纯写死」——用统一的暖纸色板 Token、克制留白、清晰字体层级与内容块排版系统驱动整套界面。',
    pillars: [
      {
        id: 'p-fe-1',
        title: '1. 暖纸阅读美学三要素',
        summary:
          '用低饱和暖米白替代刺眼纯白，用深炭墨替代纯黑，用 680px 黄金行宽与 1.78 行距建立呼吸感。',
        keyPoints: [
          '所有颜色与间距抽成语义 Token，天然支持暖纸 / 羊皮 / 暖炭夜读一键切换。',
          '内容大于装饰：去掉未读红点与密集弹窗，把注意力还给正文和配图。',
        ],
        citedDocIds: ['doc-xhs-frontend'],
      },
    ],
    pitfalls: [
      '在页面里到处写死十六进制颜色和魔数间距，一旦加暗黑模式或改字号立刻崩盘。',
    ],
    openQuestions: [
      'Android 端未来打包正式版时，如何配合 Reanimated 做出类似原生阅读 App 的丝滑阻尼手感？',
    ],
  },
};
