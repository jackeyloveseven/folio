import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { FONTS, ThemePalette } from '@/theme/tokens';

interface LaunchSplashProps {
  theme: ThemePalette;
}

/**
 * 冷启动 Noon Underscore 品牌入场动画（纯 Animated + useNativeDriver，零警告、零原生依赖）。
 * 节奏：字标入场 220ms + 蓝条展开 260ms → 短暂停留 180ms → 淡出退场 220ms 后卸载。
 */
export const LaunchSplash: React.FC<LaunchSplashProps> = ({ theme }) => {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);

  // 使用 useState 惰性初始化避免 React 19 ESLint react-hooks/refs 误报
  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [wordmarkOpacity] = useState(() => new Animated.Value(0));
  const [wordmarkY] = useState(() => new Animated.Value(10));
  const [barScaleX] = useState(() => new Animated.Value(0));
  const [subOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const enterAnim = Animated.sequence([
      Animated.parallel([
        Animated.timing(wordmarkOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(wordmarkY, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(barScaleX, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(subOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(180),
    ]);

    const exitAnim = Animated.timing(containerOpacity, {
      toValue: 0,
      duration: 220,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });

    enterAnim.start(({ finished }) => {
      if (!finished) return;
      setExiting(true);
      exitAnim.start(({ finished: exitDone }) => {
        if (exitDone) {
          setVisible(false);
        }
      });
    });

    return () => {
      enterAnim.stop();
      exitAnim.stop();
    };
  }, [barScaleX, containerOpacity, subOpacity, wordmarkOpacity, wordmarkY]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents={exiting ? 'none' : 'auto'}
      style={[
        styles.overlay,
        {
          backgroundColor: theme.bg,
          opacity: containerOpacity,
        },
      ]}
    >
      <View style={styles.brandWrap}>
        <Animated.View
          style={[
            styles.wordmarkRow,
            {
              opacity: wordmarkOpacity,
              transform: [{ translateY: wordmarkY }],
            },
          ]}
        >
          <Text
            style={[
              styles.wordmark,
              { color: theme.text, fontFamily: FONTS.sans },
            ]}
          >
            FOLIO
          </Text>
          <Animated.View
            style={[
              styles.underscoreBar,
              {
                backgroundColor: theme.accent,
                transform: [{ scaleX: barScaleX }],
              },
            ]}
          />
        </Animated.View>
        <Animated.Text
          style={[
            styles.subtitle,
            {
              color: theme.textMuted,
              fontFamily: FONTS.sans,
              opacity: subOpacity,
            },
          ]}
        >
          个人知识精读与演化
        </Animated.Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWrap: {
    alignItems: 'center',
    gap: 10,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  wordmark: {
    fontSize: 40,
    fontWeight: '900',
    lineHeight: 42,
    letterSpacing: -1.6,
  },
  underscoreBar: {
    width: 22,
    height: 6,
    borderRadius: 0,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    letterSpacing: 1.2,
  },
});
