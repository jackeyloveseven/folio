import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { FONTS, ThemePalette } from '@/theme/tokens';

interface LaunchSplashProps {
  theme: ThemePalette;
}

/**
 * 冷启动轻盈入场遮罩（纯 Animated + useNativeDriver，零额外原生依赖）。
 * 节奏：入场 260ms → 停留 220ms → 退场淡出 240ms，完成后自动卸载。
 */
export const LaunchSplash: React.FC<LaunchSplashProps> = ({ theme }) => {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const containerScale = useRef(new Animated.Value(1)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(0.92)).current;
  const contentTranslateY = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    const enterAnim = Animated.parallel([
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(contentScale, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(contentTranslateY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    const exitAnim = Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 240,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(containerScale, {
        toValue: 1.03,
        duration: 240,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    const sequence = Animated.sequence([
      enterAnim,
      Animated.delay(220),
    ]);

    sequence.start(({ finished }) => {
      if (!finished) return;
      setExiting(true);
      exitAnim.start(({ finished: exitDone }) => {
        if (exitDone) {
          setVisible(false);
        }
      });
    });

    return () => {
      sequence.stop();
      exitAnim.stop();
    };
  }, [
    containerOpacity,
    containerScale,
    contentOpacity,
    contentScale,
    contentTranslateY,
  ]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents={exiting ? 'none' : 'auto'}
      style={[
        styles.overlay,
        {
          backgroundColor: theme.bg,
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
        },
      ]}
    >
      <Animated.View
        style={[
          styles.brandWrap,
          {
            opacity: contentOpacity,
            transform: [
              { scale: contentScale },
              { translateY: contentTranslateY },
            ],
          },
        ]}
      >
        <View
          style={[
            styles.markBox,
            {
              backgroundColor: theme.accent,
            },
          ]}
        >
          <Text style={[styles.markGlyph, { fontFamily: FONTS.serif }]}>
            F
          </Text>
        </View>
        <Text
          style={[
            styles.title,
            { color: theme.text, fontFamily: FONTS.sans },
          ]}
        >
          Folio · 拾页
        </Text>
        <Text
          style={[
            styles.subtitle,
            { color: theme.textMuted, fontFamily: FONTS.sans },
          ]}
        >
          个人知识精读与演化
        </Text>
      </Animated.View>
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
  markBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  markGlyph: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 32,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    letterSpacing: 0.6,
  },
});
