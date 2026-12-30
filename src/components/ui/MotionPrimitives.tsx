import React, { useEffect, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Check, Copy, RefreshCw } from 'lucide-react-native';
import { DURATION, EASE, SPRING } from '@/theme/motion';
import { triggerTapHaptic } from '@/utils/haptics';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

interface RollingDigitProps {
  digit: number;
  height: number;
  style?: StyleProp<TextStyle>;
}

const RollingDigit: React.FC<RollingDigitProps> = ({ digit, height, style }) => {
  const [translateY] = useState(() => new Animated.Value(-digit * height));

  useEffect(() => {
    Animated.timing(translateY, {
      toValue: -digit * height,
      duration: DURATION.normal,
      easing: EASE.editorialOut,
      useNativeDriver: true,
    }).start();
  }, [digit, height, translateY]);

  return (
    <View style={[styles.digitSlot, { height }]}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {DIGITS.map((d) => (
          <View key={d} style={[styles.digitCell, { height }]}>
            <Text style={[style, styles.tabularText, { lineHeight: height }]}>
              {d}
            </Text>
          </View>
        ))}
      </Animated.View>
    </View>
  );
};

interface RollingNumberProps {
  value: number;
  suffix?: string;
  style?: StyleProp<TextStyle>;
  digitHeight?: number;
}

/**
 * 逐位数字滚动组件（借鉴 NumberFlow）：
 * 配合 `tabular-nums`，确保百分号与相邻文字稳稳对齐不抖动。
 */
export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  suffix = '',
  style,
  digitHeight,
}) => {
  const flatStyle = StyleSheet.flatten(style) || {};
  const fontSize = typeof flatStyle.fontSize === 'number' ? flatStyle.fontSize : 13;
  const height = digitHeight ?? Math.round(fontSize * 1.28);
  const rounded = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  const chars = String(rounded).split('');

  return (
    <View style={[styles.rollingRow, { height }]}>
      {chars.map((ch, idx) => {
        const key = `pos-${chars.length - idx}`;
        const n = Number(ch);
        if (Number.isNaN(n)) {
          return (
            <Text key={key} style={[style, styles.tabularText, { lineHeight: height }]}>
              {ch}
            </Text>
          );
        }
        return <RollingDigit key={key} digit={n} height={height} style={style} />;
      })}
      {suffix ? (
        <Text style={[style, styles.tabularText, { lineHeight: height }]}>
          {suffix}
        </Text>
      ) : null}
    </View>
  );
};

interface SpringSwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  activeColor: string;
  inactiveColor: string;
  thumbColor?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}

/**
 * 物理回弹开关（借鉴 Animate UI）：
 * 轨道底色平滑过渡，滑块绝对居中，按压轻微横向拉伸、松手弹簧落位。
 */
export const SpringSwitch: React.FC<SpringSwitchProps> = ({
  value,
  onValueChange,
  activeColor,
  inactiveColor,
  thumbColor = '#FFFFFF',
  disabled = false,
  accessibilityLabel,
}) => {
  const [progress] = useState(() => new Animated.Value(value ? 1 : 0));
  const [stretch] = useState(() => new Animated.Value(1));

  useEffect(() => {
    Animated.spring(progress, {
      toValue: value ? 1 : 0,
      tension: SPRING.switchThumb.tension,
      friction: SPRING.switchThumb.friction,
      useNativeDriver: false,
    }).start();
  }, [value, progress]);

  const handlePressIn = () => {
    if (disabled) return;
    Animated.spring(stretch, {
      toValue: 1.12,
      speed: SPRING.pressIn.speed,
      bounciness: SPRING.pressIn.bounciness,
      useNativeDriver: false,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(stretch, {
      toValue: 1,
      tension: SPRING.switchThumb.tension,
      friction: SPRING.switchThumb.friction,
      useNativeDriver: false,
    }).start();
  };

  const handlePress = () => {
    if (disabled) return;
    triggerTapHaptic();
    onValueChange(!value);
  };

  const trackBg = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [inactiveColor, activeColor],
  });

  const thumbTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 20],
  });

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View style={[styles.switchTrack, { backgroundColor: trackBg }]}>
        <Animated.View
          style={[
            styles.switchThumb,
            {
              backgroundColor: thumbColor,
              transform: [{ translateX: thumbTranslateX }, { scaleX: stretch }],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
};

interface AnimatedCopyButtonProps {
  copied: boolean;
  onPress: () => void;
  textColor: string;
  successColor: string;
}

/**
 * 复制按钮微交互（借鉴 Magic UI）：
 * 固定 14x14 图标槽，Copy / Check 交叉缩放旋转切换，零位置跳动。
 */
export const AnimatedCopyButton: React.FC<AnimatedCopyButtonProps> = ({
  copied,
  onPress,
  textColor,
  successColor,
}) => {
  const [anim] = useState(() => new Animated.Value(copied ? 1 : 0));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: copied ? 1 : 0,
      duration: 180,
      easing: EASE.snappy,
      useNativeDriver: true,
    }).start();
  }, [copied, anim]);

  const copyOpacity = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const copyScale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] });
  const copyRotate = anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-20deg'] });

  const checkOpacity = anim;
  const checkScale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const checkRotate = anim.interpolate({ inputRange: [0, 1], outputRange: ['20deg', '0deg'] });

  return (
    <Pressable onPress={onPress} style={styles.copyBtn} hitSlop={6}>
      <View style={styles.copyIconSlot}>
        <Animated.View
          style={[
            styles.absCenter,
            {
              opacity: copyOpacity,
              transform: [{ scale: copyScale }, { rotate: copyRotate }],
            },
          ]}
        >
          <Copy size={13} color={textColor} />
        </Animated.View>
        <Animated.View
          style={[
            styles.absCenter,
            {
              opacity: checkOpacity,
              transform: [{ scale: checkScale }, { rotate: checkRotate }],
            },
          ]}
        >
          <Check size={13} color={successColor} />
        </Animated.View>
      </View>
      <Text style={[styles.copyLabel, { color: copied ? successColor : textColor }]}>
        {copied ? '已复制' : '复制'}
      </Text>
    </Pressable>
  );
};

interface StatefulStatusIconProps {
  status: 'idle' | 'loading' | 'success';
  idleIcon: React.ReactNode;
  loadingColor: string;
  successColor: string;
}

/**
 * 等待 / 完成态图标（借鉴 Animate UI）：
 * 固定 20x20 居中槽位，loading 持续顺滑旋转，success 弹性弹出对勾。
 */
export const StatefulStatusIcon: React.FC<StatefulStatusIconProps> = ({
  status,
  idleIcon,
  loadingColor,
  successColor,
}) => {
  const [spin] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    if (status === 'loading') {
      spin.setValue(0);
      loop = Animated.loop(
        Animated.timing(spin, {
          toValue: 1,
          duration: 900,
          easing: EASE.linear,
          useNativeDriver: true,
        })
      );
      loop.start();
    } else {
      spin.stopAnimation();
    }
    return () => {
      loop?.stop();
    };
  }, [status, spin]);

  useEffect(() => {
    if (status === 'success') {
      pop.setValue(0.45);
      Animated.spring(pop, {
        toValue: 1,
        tension: SPRING.pop.tension,
        friction: SPRING.pop.friction,
        useNativeDriver: true,
      }).start();
    } else {
      pop.setValue(1);
    }
  }, [status, pop]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.statusIconSlot}>
      {status === 'loading' ? (
        <Animated.View style={{ transform: [{ rotate }] }}>
          <RefreshCw size={16} color={loadingColor} strokeWidth={2.2} />
        </Animated.View>
      ) : status === 'success' ? (
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Check size={17} color={successColor} strokeWidth={2.6} />
        </Animated.View>
      ) : (
        idleIcon
      )}
    </View>
  );
};

interface GlassSurfaceProps {
  isDark: boolean;
  surfaceColor: string;
  borderColor: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * 液态玻璃浮层容器（借鉴 Liquid Glass React）：
 * - Web 端启用真 `backdrop-filter: blur(18px) saturate(180%)`
 * - Native 端采用高通透半透明背景 + 顶部 1px 高光棱线
 */
export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  isDark,
  surfaceColor,
  borderColor,
  style,
  children,
}) => {
  const translucentBg =
    Platform.OS === 'web'
      ? isDark
        ? 'rgba(21, 21, 24, 0.72)'
        : 'rgba(255, 255, 255, 0.76)'
      : isDark
        ? 'rgba(21, 21, 24, 0.88)'
        : 'rgba(255, 255, 255, 0.92)';

  const webBackdropStyle =
    Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(18px) saturate(180%)',
          WebkitBackdropFilter: 'blur(18px) saturate(180%)',
        } as unknown as ViewStyle)
      : null;

  return (
    <View
      style={[
        style,
        {
          backgroundColor: translucentBg || surfaceColor,
          borderColor: isDark ? 'rgba(255,255,255,0.14)' : borderColor,
          overflow: 'hidden',
        },
        webBackdropStyle,
      ]}
    >
      {/* 顶部 1px 液态高光棱线 */}
      <View
        pointerEvents="none"
        style={[
          styles.glassHighlight,
          {
            backgroundColor: isDark
              ? 'rgba(255,255,255,0.16)'
              : 'rgba(255,255,255,0.85)',
          },
        ]}
      />
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  rollingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  digitSlot: {
    overflow: 'hidden',
  },
  digitCell: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  switchTrack: {
    width: 46,
    height: 26,
    borderRadius: 13,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.16,
    shadowRadius: 2,
    elevation: 2,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  copyIconSlot: {
    width: 14,
    height: 14,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  absCenter: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  statusIconSlot: {
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glassHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: StyleSheet.hairlineWidth * 1.5,
    opacity: 0.9,
  },
});
