import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { FigureKey } from '@/domain/types';
import { ThemePalette } from '@/theme/tokens';

interface PaperFigureProps {
  figureKey: FigureKey;
  theme: ThemePalette;
  aspectRatio?: number;
  borderRadius?: number;
}

export const PaperFigure: React.FC<PaperFigureProps> = ({
  figureKey,
  theme,
  aspectRatio = 16 / 10,
  borderRadius = 12,
}) => {
  const ink = theme.text;
  const muted = theme.textSecondary;
  const faint = theme.border;
  const accent = theme.accent;
  const accentSoft = theme.accentSoft;
  const card = theme.surface;
  const base = theme.surfaceMuted;

  const renderGraphic = () => {
    switch (figureKey) {
      case 'xhs_context_cover':
        return (
          <Svg viewBox="0 0 640 400" width="100%" height="100%">
            <Rect width="640" height="400" fill={base} />
            <Defs>
              <LinearGradient id="warmGlow" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor={accent} stopOpacity="0.16" />
                <Stop offset="100%" stopColor={accent} stopOpacity="0.02" />
              </LinearGradient>
            </Defs>
            <Circle cx="520" cy="80" r="140" fill="url(#warmGlow)" />
            <Rect x="44" y="42" width="136" height="28" rx="14" fill={accentSoft} />
            <SvgText x="62" y="61" fill={accent} fontSize="13" fontWeight="600">
              CONTEXT 01 / 03
            </SvgText>
            <SvgText x="44" y="132" fill={ink} fontSize="34" fontWeight="700">
              少即是多：
            </SvgText>
            <SvgText x="44" y="178" fill={ink} fontSize="34" fontWeight="700">
              上下文窗口的黄金信噪比
            </SvgText>
            {/* 三个信息块层次 */}
            <Rect x="44" y="218" width="168" height="126" rx="12" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="62" y="250" fill={accent} fontSize="13" fontWeight="700">
              01 · 精准裁剪
            </SvgText>
            <SvgText x="62" y="280" fill={ink} fontSize="15" fontWeight="600">
              只注入当前任务
            </SvgText>
            <SvgText x="62" y="304" fill={muted} fontSize="13">
              每多 10k 冗余日志
            </SvgText>
            <SvgText x="62" y="324" fill={muted} fontSize="13">
              注意力即稀释一分
            </SvgText>

            <Rect x="236" y="218" width="168" height="126" rx="12" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="254" y="250" fill={accent} fontSize="13" fontWeight="700">
              02 · 渐进式加载
            </SvgText>
            <SvgText x="254" y="280" fill={ink} fontSize="15" fontWeight="600">
              索引 → 摘要 → 原文
            </SvgText>
            <SvgText x="254" y="304" fill={muted} fontSize="13">
              让 Agent 按需拉取
            </SvgText>
            <SvgText x="254" y="324" fill={muted} fontSize="13">
              而非一口气全塞入
            </SvgText>

            <Rect x="428" y="218" width="168" height="126" rx="12" fill={card} stroke={accent} strokeWidth="1.5" />
            <SvgText x="446" y="250" fill={accent} fontSize="13" fontWeight="700">
              03 · 状态外置
            </SvgText>
            <SvgText x="446" y="280" fill={ink} fontSize="15" fontWeight="600">
              写进笔记/计划文件
            </SvgText>
            <SvgText x="446" y="304" fill={muted} fontSize="13">
              清空对话不丢记忆
            </SvgText>
            <SvgText x="446" y="324" fill={muted} fontSize="13">
              长程任务依然清醒
            </SvgText>
          </Svg>
        );

      case 'xhs_context_funnel':
        return (
          <Svg viewBox="0 0 640 400" width="100%" height="100%">
            <Rect width="640" height="400" fill={base} />
            <SvgText x="44" y="54" fill={accent} fontSize="13" fontWeight="700">
              CONTEXT 02 / 03 · 信息提纯漏斗
            </SvgText>
            <SvgText x="44" y="88" fill={ink} fontSize="24" fontWeight="700">
              把 100k 原始仓库压缩成 4k 高密度工作记忆
            </SvgText>
            {/* 漏斗三层 */}
            <Rect x="64" y="122" width="512" height="60" rx="10" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="88" y="158" fill={muted} fontSize="16" fontWeight="600">
              原始代码库 / 历史聊天记录 / 冗长工具返回（~100k tokens）
            </SvgText>
            <Line x1="320" y1="182" x2="320" y2="206" stroke={accent} strokeWidth="2" />
            <Rect x="128" y="206" width="384" height="60" rx="10" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="156" y="242" fill={ink} fontSize="16" fontWeight="600">
              检索锚点 + 目标文件最小片段（~12k tokens）
            </SvgText>
            <Line x1="320" y1="266" x2="320" y2="290" stroke={accent} strokeWidth="2" />
            <Rect x="192" y="290" width="256" height="64" rx="12" fill={accentSoft} stroke={accent} strokeWidth="2" />
            <SvgText x="220" y="328" fill={accent} fontSize="17" fontWeight="700">
              核心约束 + 决策状态（4k）
            </SvgText>
          </Svg>
        );

      case 'xhs_context_checklist':
        return (
          <Svg viewBox="0 0 640 400" width="100%" height="100%">
            <Rect width="640" height="400" fill={base} />
            <SvgText x="44" y="54" fill={accent} fontSize="13" fontWeight="700">
              CONTEXT 03 / 03 · 每日实操检查清单
            </SvgText>
            <SvgText x="44" y="88" fill={ink} fontSize="24" fontWeight="700">
              4 个立竿见影的上下文习惯
            </SvgText>
            {[
              ['1', '每完成一个子任务，把结论写进 Plan / Markdown，而不是无限续聊'],
              ['2', '工具报错日志只保留关键堆栈，避免整屏无关构建日志污染窗口'],
              ['3', '将长期偏好沉淀在 CLAUDE.md，避免每轮重复口述背景规则'],
              ['4', '跨主题切换时果断新开会话，让模型始终处于低熵高信噪比状态'],
            ].map(([num, label], i) => (
              <G key={num} transform={`translate(44, ${118 + i * 64})`}>
                <Rect width="552" height="50" rx="10" fill={card} stroke={faint} strokeWidth="1.2" />
                <Circle cx="28" cy="25" r="12" fill={accentSoft} />
                <SvgText x="24" y="30" fill={accent} fontSize="13" fontWeight="700">
                  {num}
                </SvgText>
                <SvgText x="52" y="30" fill={ink} fontSize="14.5" fontWeight="500">
                  {label}
                </SvgText>
              </G>
            ))}
          </Svg>
        );

      case 'x_agent_loop':
        return (
          <Svg viewBox="0 0 640 380" width="100%" height="100%">
            <Rect width="640" height="380" fill={base} />
            <SvgText x="40" y="48" fill={muted} fontSize="13" fontWeight="600">
              AUTONOMOUS AGENT LOOP · 闭环执行骨架
            </SvgText>
            {/* 闭环四节点 */}
            <Rect x="60" y="88" width="210" height="84" rx="14" fill={card} stroke={accent} strokeWidth="2" />
            <SvgText x="84" y="122" fill={accent} fontSize="12" fontWeight="700">
              01 · PERCEIVE
            </SvgText>
            <SvgText x="84" y="148" fill={ink} fontSize="16" fontWeight="700">
              读取环境与当前状态
            </SvgText>

            <Rect x="370" y="88" width="210" height="84" rx="14" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="394" y="122" fill={muted} fontSize="12" fontWeight="700">
              02 · REASON & PLAN
            </SvgText>
            <SvgText x="394" y="148" fill={ink} fontSize="16" fontWeight="700">
              推理下一步最小动作
            </SvgText>

            <Rect x="370" y="236" width="210" height="84" rx="14" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="394" y="270" fill={muted} fontSize="12" fontWeight="700">
              03 · ACT (TOOLS)
            </SvgText>
            <SvgText x="394" y="296" fill={ink} fontSize="16" fontWeight="700">
              调用工具修改真实世界
            </SvgText>

            <Rect x="60" y="236" width="210" height="84" rx="14" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <SvgText x="84" y="270" fill={accent} fontSize="12" fontWeight="700">
              04 · VERIFY & CORRECT
            </SvgText>
            <SvgText x="84" y="296" fill={ink} fontSize="16" fontWeight="700">
              基于客观反馈自我纠错
            </SvgText>

            {/* 连接箭头 */}
            <Line x1="270" y1="130" x2="364" y2="130" stroke={accent} strokeWidth="2.2" />
            <Path d="M 358 124 L 368 130 L 358 136" fill="none" stroke={accent} strokeWidth="2.2" />

            <Line x1="475" y1="172" x2="475" y2="230" stroke={accent} strokeWidth="2.2" />
            <Path d="M 469 224 L 475 234 L 481 224" fill="none" stroke={accent} strokeWidth="2.2" />

            <Line x1="370" y1="278" x2="276" y2="278" stroke={accent} strokeWidth="2.2" />
            <Path d="M 282 272 L 272 278 L 282 284" fill="none" stroke={accent} strokeWidth="2.2" />

            <Line x1="165" y1="236" x2="165" y2="178" stroke={accent} strokeWidth="2.2" strokeDasharray="5,4" />
            <Path d="M 159 184 L 165 174 L 171 184" fill="none" stroke={accent} strokeWidth="2.2" />
          </Svg>
        );

      case 'wechat_rl_paradigm':
        return (
          <Svg viewBox="0 0 640 380" width="100%" height="100%">
            <Rect width="640" height="380" fill={base} />
            <SvgText x="40" y="46" fill={muted} fontSize="13" fontWeight="600">
              POST-TRAINING EVOLUTION · 后训练范式迁移
            </SvgText>
            {/* 三个演进柱/卡片 */}
            <Rect x="40" y="84" width="168" height="244" rx="14" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="58" y="118" fill={muted} fontSize="12" fontWeight="700">
              STAGE 1
            </SvgText>
            <SvgText x="58" y="148" fill={ink} fontSize="20" fontWeight="700">
              SFT 模仿学习
            </SvgText>
            <Line x1="58" y1="168" x2="190" y2="168" stroke={faint} strokeWidth="1" />
            <SvgText x="58" y="198" fill={muted} fontSize="13.5">
              • 人工写标准答案
            </SvgText>
            <SvgText x="58" y="226" fill={muted} fontSize="13.5">
              • 记忆表层格式快
            </SvgText>
            <SvgText x="58" y="254" fill={muted} fontSize="13.5">
              • 泛化上限受限于
            </SvgText>
            <SvgText x="68" y="276" fill={muted} fontSize="13.5">
              标注者自身水平
            </SvgText>

            <Rect x="236" y="84" width="168" height="244" rx="14" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="254" y="118" fill={muted} fontSize="12" fontWeight="700">
              STAGE 2
            </SvgText>
            <SvgText x="254" y="148" fill={ink} fontSize="20" fontWeight="700">
              RLHF 偏好对齐
            </SvgText>
            <Line x1="254" y1="168" x2="386" y2="168" stroke={faint} strokeWidth="1" />
            <SvgText x="254" y="198" fill={muted} fontSize="13.5">
              • 奖励模型打分
            </SvgText>
            <SvgText x="254" y="226" fill={muted} fontSize="13.5">
              • 擅长对话礼貌度
            </SvgText>
            <SvgText x="254" y="254" fill={muted} fontSize="13.5">
              • 易出现 Reward
            </SvgText>
            <SvgText x="264" y="276" fill={muted} fontSize="13.5">
              Hacking 与阿谀
            </SvgText>

            <Rect x="432" y="84" width="168" height="244" rx="14" fill={accentSoft} stroke={accent} strokeWidth="2" />
            <SvgText x="450" y="118" fill={accent} fontSize="12" fontWeight="700">
              STAGE 3 · NOW
            </SvgText>
            <SvgText x="450" y="148" fill={ink} fontSize="20" fontWeight="700">
              RLVR 可验证奖励
            </SvgText>
            <Line x1="450" y1="168" x2="582" y2="168" stroke={accent} strokeWidth="1" opacity="0.4" />
            <SvgText x="450" y="198" fill={ink} fontSize="13.5">
              • 单元测试 / 数学验证
            </SvgText>
            <SvgText x="450" y="226" fill={ink} fontSize="13.5">
              • 涌现反思与回溯
            </SvgText>
            <SvgText x="450" y="254" fill={ink} fontSize="13.5">
              • 算力越多，推理
            </SvgText>
            <SvgText x="460" y="276" fill={ink} fontSize="13.5">
              能力持续扩展
            </SvgText>
          </Svg>
        );

      case 'blog_agent_patterns':
        return (
          <Svg viewBox="0 0 640 380" width="100%" height="100%">
            <Rect width="640" height="380" fill={base} />
            <SvgText x="40" y="46" fill={muted} fontSize="13" fontWeight="600">
              WORKFLOWS VS AUTONOMOUS AGENTS · 架构光谱
            </SvgText>
            {/* 左：确定性编排 */}
            <Rect x="40" y="82" width="264" height="248" rx="14" fill={card} stroke={faint} strokeWidth="1.5" />
            <SvgText x="62" y="116" fill={muted} fontSize="13" fontWeight="700">
              确定性工作流（Workflows）
            </SvgText>
            <Rect x="62" y="142" width="66" height="44" rx="8" fill={base} stroke={faint} />
            <SvgText x="77" y="169" fill={ink} fontSize="13">
              路由
            </SvgText>
            <Line x1="128" y1="164" x2="146" y2="164" stroke={muted} strokeWidth="1.6" />
            <Rect x="146" y="142" width="66" height="44" rx="8" fill={base} stroke={faint} />
            <SvgText x="161" y="169" fill={ink} fontSize="13">
              并行
            </SvgText>
            <Line x1="212" y1="164" x2="230" y2="164" stroke={muted} strokeWidth="1.6" />
            <Rect x="230" y="142" width="54" height="44" rx="8" fill={base} stroke={faint} />
            <SvgText x="242" y="169" fill={ink} fontSize="13">
              汇总
            </SvgText>
            <SvgText x="62" y="226" fill={muted} fontSize="13.5">
              适用：边界清晰、延迟与成本可控
            </SvgText>
            <SvgText x="62" y="252" fill={muted} fontSize="13.5">
              优势：90% 生产场景的最优性价比
            </SvgText>
            <SvgText x="62" y="286" fill={accent} fontSize="13" fontWeight="600">
              → 优先从简单组合起步
            </SvgText>

            {/* 右：自主智能体 */}
            <Rect x="336" y="82" width="264" height="248" rx="14" fill={card} stroke={accent} strokeWidth="1.8" />
            <SvgText x="358" y="116" fill={accent} fontSize="13" fontWeight="700">
              自主智能体（Agents）
            </SvgText>
            <Circle cx="468" cy="176" r="44" fill={accentSoft} stroke={accent} strokeWidth="1.8" />
            <SvgText x="441" y="172" fill={accent} fontSize="13" fontWeight="700">
              LLM 自主
            </SvgText>
            <SvgText x="441" y="191" fill={accent} fontSize="13" fontWeight="700">
              决策循环
            </SvgText>
            <SvgText x="358" y="252" fill={ink} fontSize="13.5">
              适用：开放式探索、步数无法预知
            </SvgText>
            <SvgText x="358" y="282" fill={muted} fontSize="13.5">
              前提：必须有沙箱隔离与清晰停止条件
            </SvgText>
          </Svg>
        );

      case 'arxiv_test_time':
        return (
          <Svg viewBox="0 0 640 380" width="100%" height="100%">
            <Rect width="640" height="380" fill={base} />
            <SvgText x="40" y="44" fill={muted} fontSize="12.5" fontWeight="600">
              FIGURE 1 · TEST-TIME COMPUTE SCALING LAW (ILLUSTRATIVE)
            </SvgText>
            {/* 坐标轴 */}
            <Line x1="74" y1="312" x2="588" y2="312" stroke={muted} strokeWidth="1.5" />
            <Line x1="74" y1="74" x2="74" y2="312" stroke={muted} strokeWidth="1.5" />
            {/* 网格虚线 */}
            <Line x1="74" y1="252" x2="588" y2="252" stroke={faint} strokeDasharray="4,4" />
            <Line x1="74" y1="192" x2="588" y2="192" stroke={faint} strokeDasharray="4,4" />
            <Line x1="74" y1="132" x2="588" y2="132" stroke={faint} strokeDasharray="4,4" />

            {/* 曲线 1：传统大参数单次采样 */}
            <Path
              d="M 90 256 C 190 236, 330 226, 566 218"
              fill="none"
              stroke={muted}
              strokeWidth="2.4"
              strokeDasharray="6,4"
            />
            <SvgText x="404" y="206" fill={muted} fontSize="13" fontWeight="600">
              14× 大模型单次前向
            </SvgText>

            {/* 曲线 2：小模型 + 自适应测试时算力 */}
            <Path
              d="M 90 282 C 180 240, 290 154, 566 96"
              fill="none"
              stroke={accent}
              strokeWidth="3.4"
            />
            <Circle cx="242" cy="196" r="5" fill={accent} />
            <Circle cx="394" cy="134" r="5" fill={accent} />
            <Circle cx="566" cy="96" r="5" fill={accent} />
            <SvgText x="334" y="106" fill={accent} fontSize="13.5" fontWeight="700">
              小模型 + 过程验证器（PRM 搜索）
            </SvgText>

            <SvgText x="256" y="348" fill={muted} fontSize="13">
              测试时推理预算（log FLOPs / Thinking Tokens） →
            </SvgText>
            <SvgText x="24" y="198" fill={muted} fontSize="12" transform="rotate(-90 24 198)">
              MATH 准确率
            </SvgText>
          </Svg>
        );

      case 'diffusion_rl_lineage':
        return (
          <Svg viewBox="0 0 680 410" width="100%" height="100%">
            <Rect width="680" height="410" fill={base} />
            <SvgText x="32" y="38" fill={accent} fontSize="12" fontWeight="700">
              DIFFUSION RL LINEAGE · 主流范式演进与机制对比
            </SvgText>
            <SvgText x="32" y="64" fill={ink} fontSize="20" fontWeight="700">
              从 SDE 轨迹策略梯度，走向前向加噪流上的直接偏好优化
            </SvgText>

            {/* Stage 1: Flow-GRPO */}
            <Rect x="28" y="88" width="194" height="278" rx="13" fill={card} stroke={faint} strokeWidth="1.5" />
            <Rect x="42" y="102" width="84" height="22" rx="6" fill={base} />
            <SvgText x="52" y="117" fill={muted} fontSize="11.5" fontWeight="700">
              STAGE 01
            </SvgText>
            <SvgText x="42" y="148" fill={ink} fontSize="17" fontWeight="700">
              Flow-GRPO
            </SvgText>
            <SvgText x="42" y="168" fill={accent} fontSize="11.5" fontWeight="600">
              ODE → SDE 注入随机性
            </SvgText>
            <Line x1="42" y1="180" x2="208" y2="180" stroke={faint} strokeWidth="1" />
            <SvgText x="42" y="204" fill={ink} fontSize="12.5" fontWeight="600">
              核心改法：
            </SvgText>
            <SvgText x="42" y="224" fill={muted} fontSize="12">
              • 确定性 Flow 改写为 SDE
            </SvgText>
            <SvgText x="42" y="243" fill={muted} fontSize="12">
              • 同 Prompt 采 G 张算组优势
            </SvgText>
            <SvgText x="42" y="262" fill={muted} fontSize="12">
              • 沿反向去噪步算 log p 梯度
            </SvgText>
            <Rect x="42" y="284" width="166" height="66" rx="8" fill={base} />
            <SvgText x="52" y="304" fill={accent} fontSize="11.5" fontWeight="700">
              现实瓶颈：
            </SvgText>
            <SvgText x="52" y="322" fill={muted} fontSize="11.5">
              绑定一阶 SDE 采样器，
            </SvgText>
            <SvgText x="52" y="339" fill={muted} fontSize="11.5">
              反向步似然方差大、开销高
            </SvgText>

            {/* 箭头 1 -> 2 */}
            <Line x1="222" y1="220" x2="241" y2="220" stroke={accent} strokeWidth="2" />
            <Path d="M 235 214 L 243 220 L 235 226" fill="none" stroke={accent} strokeWidth="2" />

            {/* Stage 2: DiffusionNFT */}
            <Rect x="243" y="88" width="194" height="278" rx="13" fill={card} stroke={accent} strokeWidth="1.8" />
            <Rect x="257" y="102" width="84" height="22" rx="6" fill={accentSoft} />
            <SvgText x="267" y="117" fill={accent} fontSize="11.5" fontWeight="700">
              STAGE 02
            </SvgText>
            <SvgText x="257" y="148" fill={ink} fontSize="17" fontWeight="700">
              DiffusionNFT
            </SvgText>
            <SvgText x="257" y="168" fill={accent} fontSize="11.5" fontWeight="600">
              前向流对比 · 脱离似然束缚
            </SvgText>
            <Line x1="257" y1="180" x2="423" y2="180" stroke={faint} strokeWidth="1" />
            <SvgText x="257" y="204" fill={ink} fontSize="12.5" fontWeight="600">
              核心改法：
            </SvgText>
            <SvgText x="257" y="224" fill={muted} fontSize="12">
              • 绕开反向 SDE 似然估计
            </SvgText>
            <SvgText x="257" y="243" fill={muted} fontSize="12">
              • 直接在前向 Flow 损失上
            </SvgText>
            <SvgText x="265" y="260" fill={muted} fontSize="12">
              做正/负样本隐式策略对比
            </SvgText>
            <Rect x="257" y="284" width="166" height="66" rx="8" fill={accentSoft} />
            <SvgText x="267" y="304" fill={accent} fontSize="11.5" fontWeight="700">
              关键突破：
            </SvgText>
            <SvgText x="267" y="322" fill={ink} fontSize="11.5">
              任意黑盒 ODE 采样器可用，
            </SvgText>
            <SvgText x="267" y="339" fill={ink} fontSize="11.5">
              原生兼容 CFG 与低步数加速
            </SvgText>

            {/* 箭头 2 -> 3 */}
            <Line x1="437" y1="220" x2="456" y2="220" stroke={accent} strokeWidth="2" />
            <Path d="M 450 214 L 458 220 L 450 226" fill="none" stroke={accent} strokeWidth="2" />

            {/* Stage 3: Diffusion-ART & 精细演化 */}
            <Rect x="458" y="88" width="194" height="278" rx="13" fill={card} stroke={faint} strokeWidth="1.5" />
            <Rect x="472" y="102" width="96" height="22" rx="6" fill={base} />
            <SvgText x="481" y="117" fill={muted} fontSize="11.5" fontWeight="700">
              STAGE 03 · 演进
            </SvgText>
            <SvgText x="472" y="148" fill={ink} fontSize="17" fontWeight="700">
              精细奖励与新范式
            </SvgText>
            <SvgText x="472" y="168" fill={accent} fontSize="11.5" fontWeight="600">
              细粒度归因 · 抗 Hacking
            </SvgText>
            <Line x1="472" y1="180" x2="638" y2="180" stroke={faint} strokeWidth="1" />
            <SvgText x="472" y="204" fill={ink} fontSize="12.5" fontWeight="600">
              演进方向：
            </SvgText>
            <SvgText x="472" y="224" fill={muted} fontSize="12">
              • 空间/时间步细粒度信度分配
            </SvgText>
            <SvgText x="472" y="243" fill={muted} fontSize="12">
              • 多目标奖励解耦（美学+图文）
            </SvgText>
            <SvgText x="472" y="262" fill={muted} fontSize="12">
              • 与 On-Policy 蒸馏联合稳态
            </SvgText>
            <Rect x="472" y="284" width="166" height="66" rx="8" fill={base} />
            <SvgText x="482" y="304" fill={accent} fontSize="11.5" fontWeight="700">
              工程关注点：
            </SvgText>
            <SvgText x="482" y="322" fill={muted} fontSize="11.5">
              防单一打分器过拟合、
            </SvgText>
            <SvgText x="482" y="339" fill={muted} fontSize="11.5">
              保住构图多样性与画面质感
            </SvgText>

            <SvgText x="32" y="392" fill={muted} fontSize="11.5">
              注：本图由 Folio 知识体系引擎基于本板块多篇收藏综合整理，每阶段结论均可在下方溯源至原链接。
            </SvgText>
          </Svg>
        );

      default:
        return (
          <Svg viewBox="0 0 640 360" width="100%" height="100%">
            <Rect width="640" height="360" fill={base} />
            <Circle cx="520" cy="70" r="110" fill={accentSoft} />
            <Rect x="44" y="54" width="130" height="28" rx="14" fill={accentSoft} />
            <SvgText x="62" y="73" fill={accent} fontSize="13" fontWeight="700">
              FRESHLY SYNCED
            </SvgText>
            <SvgText x="44" y="142" fill={ink} fontSize="30" fontWeight="700">
              已从你的收藏原链接
            </SvgText>
            <SvgText x="44" y="186" fill={ink} fontSize="30" fontWeight="700">
              重构为暖纸原生正文
            </SvgText>
            <Rect x="44" y="226" width="552" height="84" rx="12" fill={card} stroke={faint} strokeWidth="1.4" />
            <SvgText x="66" y="260" fill={muted} fontSize="14.5">
              ✓ 原文结构与配图已本地适配   ✓ 广告与冗余标签已剥离
            </SvgText>
            <SvgText x="66" y="288" fill={accent} fontSize="14.5" fontWeight="600">
              ✓ 支持划句高亮、个人批注与 Claude 伴读追问
            </SvgText>
          </Svg>
        );
    }
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          aspectRatio,
          borderRadius,
          borderColor: theme.border,
          backgroundColor: theme.surfaceMuted,
        },
      ]}
    >
      {renderGraphic()}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
  },
});
