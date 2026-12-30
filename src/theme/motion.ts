import { Easing, LayoutAnimation, Platform, UIManager } from 'react-native';

// Android 兼容：老架构下需显式开启 LayoutAnimation，新架构下调用无害
if (Platform.OS === 'android') {
  try {
    UIManager.setLayoutAnimationEnabledExperimental?.(true);
  } catch {
    // ignore
  }
}

/**
 * 全局贝塞尔缓动曲线（对应 Bézier Easing 双控制点节奏）：
 * - editorialOut: 利落起步、舒缓落位，适合文字滚轮与内容入场
 * - snappy: 微交互即时响应，适合复制图标切换与进度丝线
 * - liquid: 苹果系统级悬浮层/抽屉收口
 */
export const EASE = {
  editorialOut: Easing.bezier(0.22, 1, 0.36, 1),
  snappy: Easing.bezier(0.16, 1, 0.3, 1),
  liquid: Easing.bezier(0.32, 0.72, 0, 1),
  linear: Easing.linear,
} as const;

export const DURATION = {
  instant: 120,
  fast: 190,
  normal: 260,
  slow: 360,
} as const;

/**
 * 全局物理弹簧参数（对应 Motion / Animate UI 物理回弹）：
 */
export const SPRING = {
  pressIn: { speed: 42, bounciness: 0 },
  pressOut: { speed: 28, bounciness: 6 },
  indicator: { tension: 260, friction: 26 },
  switchThumb: { tension: 300, friction: 22 },
  pop: { tension: 320, friction: 18 },
} as const;

/**
 * 触发跨元素平滑让位布局过渡（类 Motion `layout`）。
 * Web 端由浏览器原生布局处理，不调用 LayoutAnimation。
 */
export function animateLayout(duration = 240): void {
  if (Platform.OS === 'web') return;
  try {
    LayoutAnimation.configureNext({
      duration,
      create: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
      update: {
        type: LayoutAnimation.Types.easeInEaseOut,
      },
      delete: {
        type: LayoutAnimation.Types.easeInEaseOut,
        property: LayoutAnimation.Properties.opacity,
      },
    });
  } catch {
    // 忽略不支持的平台异常
  }
}
