import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SlidersHorizontal } from 'lucide-react-native';

import { colors, font, gutter, s, springs } from '@/theme';
import { formatCount } from '@/utils/format';

import { Icon } from './ui/Icon';

interface ProgressIndicatorProps {
  title: string;
  onPressTitle: () => void;
  reviewed: number;
  total: number;
  reduceMotion?: boolean;
  /** Shown before the count when the order isn't the default, e.g. "Oldest first". */
  orderLabel?: string | null;
  /** Opens the swipe options (order, start over). */
  onOptions?: () => void;
}

/** Swipe header: the source selector on the left, position in the stack on the right, bar below. */
export function ProgressIndicator({
  title,
  onPressTitle,
  reviewed,
  total,
  reduceMotion = false,
  orderLabel = null,
  onOptions,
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
      <View style={styles.row}>
        <Pressable
          onPress={onPressTitle}
          accessibilityRole="button"
          accessibilityLabel={`Reviewing ${title}. Change source`}
          hitSlop={10}
          style={styles.source}
        >
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Icon name="chevronDown" size={15} color="#6A6D74" />
        </Pressable>
        <View style={styles.right}>
          <Text
            style={styles.count}
            numberOfLines={1}
            accessibilityLabel={`${orderLabel ? `${orderLabel}. ` : ''}${formatCount(reviewed)} of ${formatCount(total)} reviewed`}
          >
            {orderLabel ? <Text style={styles.order}>{orderLabel} · </Text> : null}
            {formatCount(reviewed)} of {formatCount(total)}
          </Text>
          {onOptions ? (
            <Pressable
              onPress={onOptions}
              accessibilityRole="button"
              accessibilityLabel="Swipe options"
              accessibilityHint="Change the order or start over"
              hitSlop={10}
              style={({ pressed }) => [styles.options, pressed && styles.pressed]}
            >
              <SlidersHorizontal color={colors.textSecondary} size={s(15)} strokeWidth={2.2} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={styles.track} accessibilityRole="progressbar">
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: gutter,
    marginTop: s(2),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(12),
  },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    flexShrink: 1,
  },
  title: {
    ...font(17, 'bold', { letterSpacing: -0.3, lineHeight: 20.5 }),
    flexShrink: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    flexShrink: 0,
  },
  count: {
    ...font(11, 'semibold', { lineHeight: 13.5, color: colors.textSecondary }),
    fontVariant: ['tabular-nums'],
  },
  order: {
    color: colors.blue,
  },
  options: {
    width: s(28),
    height: s(28),
    borderRadius: s(14),
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  track: {
    height: s(4),
    borderRadius: s(4),
    backgroundColor: colors.track,
    overflow: 'hidden',
    marginTop: s(13),
    marginBottom: s(16),
  },
  fill: {
    height: '100%',
    borderRadius: s(4),
    backgroundColor: colors.blue,
  },
});
