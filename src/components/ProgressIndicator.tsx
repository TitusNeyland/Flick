import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { colors, radii, springs, typography } from '@/theme';
import { formatCount } from '@/utils/format';

interface ProgressIndicatorProps {
  reviewed: number;
  total: number;
  reduceMotion?: boolean;
}

export function ProgressIndicator({
  reviewed,
  total,
  reduceMotion = false,
}: ProgressIndicatorProps) {
  const progress = total > 0 ? Math.min(reviewed / total, 1) : 0;
  const width = useSharedValue(progress);

  useEffect(() => {
    width.value = reduceMotion
      ? withTiming(progress, { duration: 1 })
      : withSpring(progress, springs.gentle);
  }, [progress, reduceMotion, width]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${Math.max(width.value * 100, 0)}%`,
  }));

  return (
    <View style={styles.wrap}>
      <Text
        style={styles.label}
        accessibilityLabel={`${formatCount(reviewed)} of ${formatCount(total)} photos reviewed`}
      >
        {formatCount(reviewed)} / {formatCount(total)} photos
      </Text>
      <View style={styles.track} accessibilityRole="progressbar">
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 20,
    gap: 8,
  },
  label: {
    ...typography.counter,
  },
  track: {
    height: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.creamDark,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.electricBlue,
  },
});
