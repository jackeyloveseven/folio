import { Platform, Vibration } from 'react-native';

/**
 * 轻量触觉反馈（Android 原生轻震，Web 静默无副作用）
 */
export function triggerTapHaptic() {
  if (Platform.OS === 'android') {
    try {
      Vibration.vibrate(8);
    } catch {}
  }
}

export function triggerSuccessHaptic() {
  if (Platform.OS === 'android') {
    try {
      Vibration.vibrate([0, 10, 45, 14]);
    } catch {}
  }
}
