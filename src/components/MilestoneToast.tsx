import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, radii, shadows, springs, typography } from '@/theme';

export function MilestoneToast({ message }: { message: string | null }) {
  const visible = useSharedValue(0);

  useEffect(() => {
    visible.value = message
      ? withSpring(1, springs.snappy)
      : withTiming(0, { duration: 160 });
  }, [message, visible]);

  const style = useAnimatedStyle(() => ({
    opacity: visible.value,
    transform: [{ translateY: (1 - visible.value) * 10 }, { scale: 0.96 + visible.value * 0.04 }],
  }));

  if (!message) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, style]}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    top: 8,
    backgroundColor: colors.sunshineYellow,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radii.pill,
    ...shadows.soft,
  },
  text: {
    ...typography.bodyStrong,
    fontSize: 14,
  },
});
