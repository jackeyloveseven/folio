import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { FigureKey } from '@/domain/types';
import { ThemePalette } from '@/theme/tokens';

interface EditorialArtworkProps {
  figureKey: FigureKey;
  theme: ThemePalette;
  aspectRatio?: number;
  borderRadius?: number;
}

/**
 * 极简杂志级矢量抽象封面（灵感源自 Anthropic Research / Substack / 包豪斯暖纸美学）
 * 严格遵循 UI/UX Pro Max：零缩微蚂蚁文字、纯粹几何张力、三主题语义响应
 */
export const EditorialArtwork: React.FC<EditorialArtworkProps> = ({
  figureKey,
  theme,
  aspectRatio = 4 / 3,
  borderRadius = 12,
}) => {
  const isDark = theme.isDark;
  const bgA = isDark ? '#24201C' : '#F4EFE6';
  const bgB = isDark ? '#1B1815' : '#EAE2D4';
  const ink = isDark ? '#EDE7DD' : '#1A1714';
  const muted = isDark ? '#463F38' : '#D4C9B8';
  const soft = isDark ? '#2E2924' : '#FAF7F1';
  const accent = theme.accent;
  const accent2 = isDark ? '#7FA8C9' : '#3E658C';
  const sage = isDark ? '#6EA884' : '#3D7654';

  const renderArt = () => {
    switch (figureKey) {
      case 'xhs_context_cover':
      case 'xhs_context_funnel':
      case 'xhs_context_checklist':
        // 同心黄金信噪比：精密圆环与赤陶核心焦点
        return (
          <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
            <Defs>
              <LinearGradient id="ctxBg" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={bgA} />
                <Stop offset="1" stopColor={bgB} />
              </LinearGradient>
            </Defs>
            <Rect width="320" height="200" fill="url(#ctxBg)" />
            {/* 极细建筑坐标线 */}
            <Line x1="40" y1="0" x2="40" y2="200" stroke={muted} strokeWidth="0.8" opacity="0.45" />
            <Line x1="160" y1="0" x2="160" y2="200" stroke={muted} strokeWidth="0.8" opacity="0.45" />
            <Line x1="280" y1="0" x2="280" y2="200" stroke={muted} strokeWidth="0.8" opacity="0.45" />
            <Line x1="0" y1="100" x2="320" y2="100" stroke={muted} strokeWidth="0.8" opacity="0.45" />
            {/* 同心滤波圆环 */}
            <Circle cx="160" cy="100" r="82" fill="none" stroke={muted} strokeWidth="1.2" strokeDasharray="3 5" />
            <Circle cx="160" cy="100" r="56" fill={soft} fillOpacity="0.55" stroke={ink} strokeWidth="1.1" strokeOpacity="0.25" />
            <Circle cx="160" cy="100" r="30" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="1.5" />
            <Circle cx="160" cy="100" r="10" fill={accent} />
            {/* 右上角极简节奏条 */}
            <Rect x="234" y="28" width="52" height="3.5" rx="2" fill={ink} opacity="0.22" />
            <Rect x="252" y="38" width="34" height="3.5" rx="2" fill={accent} opacity="0.65" />
          </Svg>
        );

      case 'diffusion_rl_lineage':
      case 'wechat_rl_paradigm':
      case 'sync_wechat_eval':
        // 连续流场轨迹（ODE → SDE → Flow）：三条优雅贝塞尔轨迹与演进锚点
        return (
          <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
            <Defs>
              <LinearGradient id="flowBg" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={isDark ? '#251E1A' : '#F6EFE6'} />
                <Stop offset="1" stopColor={isDark ? '#1A1714' : '#EBE0D0'} />
              </LinearGradient>
            </Defs>
            <Rect width="320" height="200" fill="url(#flowBg)" />
            {/* 柔和背景流场 */}
            <Path d="M-10 155 C70 150, 110 45, 195 72 C245 88, 275 40, 330 48" fill="none" stroke={muted} strokeWidth="1.4" opacity="0.6" />
            <Path d="M-10 172 C85 162, 128 74, 212 96 C260 108, 285 68, 330 74" fill="none" stroke={accent} strokeWidth="2.4" opacity="0.9" />
            <Path d="M-10 132 C68 120, 102 32, 178 48 C236 60, 266 24, 330 30" fill="none" stroke={ink} strokeWidth="1" strokeDasharray="4 4" opacity="0.28" />
            {/* 三阶段演进节点 */}
            <Circle cx="76" cy="134" r="14" fill={soft} stroke={ink} strokeWidth="1.4" strokeOpacity="0.45" />
            <Circle cx="76" cy="134" r="4.5" fill={ink} opacity="0.65" />
            <Circle cx="168" cy="84" r="20" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="1.8" />
            <Circle cx="168" cy="84" r="7.5" fill={accent} />
            <Circle cx="258" cy="76" r="15" fill={soft} stroke={sage} strokeWidth="1.6" />
            <Circle cx="258" cy="76" r="5" fill={sage} />
          </Svg>
        );

      case 'x_agent_loop':
      case 'blog_agent_patterns':
      case 'sync_xhs_mcp':
      case 'sync_x_memory':
        // 自主 Agent 轨道闭环：双环对称路由与结构节点
        return (
          <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
            <Defs>
              <LinearGradient id="agentBg" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={isDark ? '#1D2228' : '#EEF2F6'} />
                <Stop offset="1" stopColor={isDark ? '#171A1E' : '#E3E9F0'} />
              </LinearGradient>
            </Defs>
            <Rect width="320" height="200" fill="url(#agentBg)" />
            {/* 对称模块方格 */}
            <Rect x="44" y="42" width="68" height="44" rx="10" fill={soft} stroke={accent2} strokeWidth="1.4" strokeOpacity="0.55" />
            <Rect x="208" y="42" width="68" height="44" rx="10" fill={soft} stroke={ink} strokeWidth="1.2" strokeOpacity="0.22" />
            <Rect x="122" y="114" width="76" height="44" rx="10" fill={accent} fillOpacity="0.15" stroke={accent} strokeWidth="1.6" />
            {/* 闭环连线 */}
            <Path d="M112 64 L208 64" stroke={ink} strokeWidth="1.3" opacity="0.35" />
            <Path d="M242 86 C242 128, 224 136, 198 136" fill="none" stroke={accent} strokeWidth="1.8" />
            <Path d="M122 136 C92 136, 78 124, 78 86" fill="none" stroke={accent2} strokeWidth="1.8" />
            <Circle cx="78" cy="64" r="5" fill={accent2} />
            <Circle cx="242" cy="64" r="5" fill={ink} opacity="0.5" />
            <Circle cx="160" cy="136" r="6" fill={accent} />
          </Svg>
        );

      case 'arxiv_test_time':
      default:
        // 科研论文与数学缩放曲线：精致对数坐标系 + 暖赤陶收益曲面
        return (
          <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
            <Defs>
              <LinearGradient id="paperBg" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={isDark ? '#231E1C' : '#F6F1EA'} />
                <Stop offset="1" stopColor={isDark ? '#1A1614' : '#ECE3D6'} />
              </LinearGradient>
              <LinearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={accent} stopOpacity="0.28" />
                <Stop offset="1" stopColor={accent} stopOpacity="0.02" />
              </LinearGradient>
            </Defs>
            <Rect width="320" height="200" fill="url(#paperBg)" />
            {/* 坐标网格 */}
            <Line x1="42" y1="32" x2="42" y2="164" stroke={ink} strokeWidth="1.1" opacity="0.28" />
            <Line x1="42" y1="164" x2="286" y2="164" stroke={ink} strokeWidth="1.1" opacity="0.28" />
            <Line x1="42" y1="120" x2="286" y2="120" stroke={muted} strokeWidth="0.9" strokeDasharray="3 4" />
            <Line x1="42" y1="76" x2="286" y2="76" stroke={muted} strokeWidth="0.9" strokeDasharray="3 4" />
            {/* 缩放定律曲线与柔光面积 */}
            <Path d="M42 156 C96 150, 148 118, 204 78 C236 56, 260 44, 282 38 L282 164 L42 164 Z" fill="url(#curveFill)" />
            <Path d="M42 156 C96 150, 148 118, 204 78 C236 56, 260 44, 282 38" fill="none" stroke={accent} strokeWidth="2.4" />
            <Circle cx="204" cy="78" r="5.5" fill={accent} />
            <Circle cx="204" cy="78" r="12" fill={accent} fillOpacity="0.16" />
          </Svg>
        );
    }
  };

  return (
    <View
      style={[
        styles.frame,
        {
          aspectRatio,
          borderRadius,
          borderColor: theme.borderSubtle,
          backgroundColor: theme.surfaceMuted,
        },
      ]}
    >
      {renderArt()}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
  },
});
