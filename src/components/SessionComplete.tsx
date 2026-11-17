import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { Check, Sparkles } from 'lucide-react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { lightImpact, successHaptic } from '@/services/haptics';
import { colors, font, s, springs, typography } from '@/theme';
import { countLabel } from '@/utils/format';

import { AnimatedButton } from './AnimatedButton';
import { StatTile } from './StatTile';

interface SessionCompleteProps {
  sourceTitle: string;
  reviewed: number;
  kept: number;
  /** Keepers across this whole cleanup (every source since the last confirmed deletion). */
  keptThisCleanup: number;
  pending: number;
  onReview: () => void;
  onKeepers: () => void;
  onChooseSource: () => void;
  onRestart: () => void;
}

export function SessionComplete({
  sourceTitle,
  reviewed,
  kept,
  keptThisCleanup,
  pending,
  onReview,
  onKeepers,
  onChooseSource,
  onRestart,
}: SessionCompleteProps) {
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    pop.value = reduceMotion ? 1 : withDelay(120, withSpring(1, springs.snappy));
    void successHaptic();
  }, [pop, reduceMotion]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.6 + pop.value * 0.4 }, { rotate: `${(1 - pop.value) * -18}deg` }],
    opacity: pop.value,
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.body}>
        <Animated.View style={[styles.badge, badgeStyle]}>
          <Check color={colors.limeInk} size={42} strokeWidth={3} />
        </Animated.View>
        <Text style={styles.eyebrow}>{sourceTitle}</Text>
        <Text style={styles.title}>All caught up here.</Text>
        <Text style={styles.subtitle}>Look at you making space for new memories.</Text>
        <View style={styles.stats}>
          <StatTile label="Reviewed" value={reviewed} accent={colors.blue} />
          <StatTile label="Kept" value={kept} accent={colors.lime} />
          <StatTile label="To delete" value={pending} accent={colors.coral} />
        </View>
        {keptThisCleanup > 0 ? (
          <Pressable
            onPress={() => {
              void lightImpact();
              onKeepers();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Let's do something with the good ones. ${countLabel(keptThisCleanup, 'keeper')}`}
            style={({ pressed }) => [styles.keepers, pressed && styles.pressed]}
          >
            <View style={styles.keepersIcon}>
              <Sparkles color={colors.blue} size={18} strokeWidth={2.4} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.keepersTitle}>Let&apos;s do something with the good ones.</Text>
              <Text style={styles.keepersSub}>
                {countLabel(keptThisCleanup, 'keeper')} · collect, protect or share them
              </Text>
            </View>
            <Text style={styles.keepersArrow}>→</Text>
          </Pressable>
        ) : (
          <Text style={styles.note}>
            {pending > 0
              ? 'Nothing is gone yet. Review your selections before anything leaves your phone.'
              : 'Nothing is waiting to be deleted.'}
          </Text>
        )}
      </View>
      <View style={styles.actions}>
        {pending > 0 ? (
          <AnimatedButton label="Review deletions" variant="danger" onPress={onReview} />
        ) : (
          <AnimatedButton label="Choose something else" onPress={onChooseSource} />
        )}
        <AnimatedButton label="Review these again" variant="ghost" onPress={onRestart} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  body: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  badge: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  eyebrow: {
    ...typography.eyebrow,
  },
  title: {
    ...typography.title,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    textAlign: 'center',
  },
  stats: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 16,
  },
  note: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 300,
  },
  keepers: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    width: '100%',
    marginTop: s(8),
    backgroundColor: colors.blueWash,
    borderRadius: s(14),
    padding: s(12),
  },
  keepersIcon: {
    width: s(36),
    height: s(36),
    borderRadius: s(11),
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepersTitle: {
    ...font(12, 'bold', { lineHeight: 15 }),
  },
  keepersSub: {
    ...font(10, 'regular', { lineHeight: 12.5, color: colors.textSecondary }),
    marginTop: s(3),
  },
  keepersArrow: {
    ...font(14, 'bold', { color: colors.blue }),
  },
  actions: {
    paddingHorizontal: 24,
    gap: 4,
  },
});
