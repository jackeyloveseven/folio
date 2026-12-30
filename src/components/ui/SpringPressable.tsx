import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { triggerTapHaptic } from '@/utils/haptics';
import { SPRING } from '@/theme/motion';

interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: boolean;
  children: React.ReactNode;
}

export const SpringPressable: React.FC<SpringPressableProps> = ({
  style,
  scaleTo = 0.982,
  haptic = false,
  onPressIn,
  onPressOut,
  onPress,
  children,
  ...rest
}) => {
  const [scale] = useState(() => new Animated.Value(1));

  const handlePressIn: PressableProps['onPressIn'] = (e) => {
    Animated.spring(scale, {
      toValue: scaleTo,
      useNativeDriver: true,
      speed: SPRING.pressIn.speed,
      bounciness: SPRING.pressIn.bounciness,
    }).start();
    onPressIn?.(e);
  };

  const handlePressOut: PressableProps['onPressOut'] = (e) => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: SPRING.pressOut.speed,
      bounciness: SPRING.pressOut.bounciness,
    }).start();
    onPressOut?.(e);
  };

  const handlePress: PressableProps['onPress'] = (e) => {
    if (haptic) triggerTapHaptic();
    onPress?.(e);
  };

  return (
    <Pressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      {...rest}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};
