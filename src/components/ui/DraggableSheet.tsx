import React, { useEffect, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { ThemePalette } from '@/theme/tokens';

const DESKTOP_SHEET_BREAKPOINT = 920;

interface DraggableSheetProps {
  visible: boolean;
  onClose: () => void;
  theme: ThemePalette;
  maxWidth?: number;
  heightRatio?: number;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * 手机端跟手阻尼底部抽屉（支持手指下滑关闭 + 弹性回弹）
 */
export const DraggableSheet: React.FC<DraggableSheetProps> = ({
  visible,
  onClose,
  theme,
  maxWidth = 480,
  heightRatio,
  contentStyle,
  children,
}) => {
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_SHEET_BREAKPOINT;
  const [translateY] = useState(() => new Animated.Value(320));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      translateY.setValue(isDesktop ? 18 : 260);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          damping: 24,
          stiffness: 260,
          mass: 0.85,
        }),
      ]).start();
    }
  }, [visible, isDesktop, translateY, backdropOpacity]);

  const animateClose = () => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: isDesktop ? 16 : 380,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const [panResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) {
          translateY.setValue(g.dy);
        } else {
          // 轻微向上拉时提供细腻橡皮筋阻尼
          translateY.setValue(g.dy * 0.16);
        }
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 96 || g.vy > 0.85) {
          animateClose();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 20,
            stiffness: 260,
          }).start();
        }
      },
    })
  );

  const pctLabel = heightRatio
    ? (`${Math.round(heightRatio * 100)}%` as `${number}%`)
    : undefined;
  const sheetHeightStyle: ViewStyle = isDesktop
    ? { maxHeight: pctLabel ?? '78%' }
    : heightRatio && heightRatio >= 0.8
    ? { height: pctLabel }
    : pctLabel
    ? { maxHeight: pctLabel }
    : { maxHeight: '84%' };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={animateClose}
    >
      <View
        style={[
          styles.root,
          isDesktop && styles.desktopRoot,
        ]}
      >
        <Animated.View
          style={[
            styles.backdrop,
            { opacity: backdropOpacity },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={animateClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            isDesktop && styles.desktopSheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              maxWidth,
              ...sheetHeightStyle,
              transform: [{ translateY }],
            },
            contentStyle,
          ]}
        >
          {/* 移动端顶部跟手拖拽区 + 暖灰把手；桌面端以精致居中浮窗呈现 */}
          {!isDesktop && (
            <View {...panResponder.panHandlers} style={styles.handleArea}>
              <View
                style={[styles.handleBar, { backgroundColor: theme.border }]}
              />
            </View>
          )}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  desktopRoot: {
    justifyContent: 'center',
    padding: 24,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(18, 16, 14, 0.44)',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  desktopSheet: {
    borderRadius: 20,
    borderBottomWidth: 1,
    paddingTop: 12,
  },
  handleArea: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handleBar: {
    width: 38,
    height: 4.5,
    borderRadius: 99,
  },
});
