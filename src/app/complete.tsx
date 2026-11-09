import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { Check } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { Screen } from '@/components/Screen';
import { StatTile } from '@/components/StatTile';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSession } from '@/hooks/useSession';
import { successHaptic } from '@/services/haptics';
import { colors, springs, typography } from '@/theme';

export default function CompleteScreen() {
  const session = useSession();
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    pop.value = reduceMotion ? 1 : withDelay(120, withSpring(1, springs.snappy));
    void successHaptic();
  }, [pop, reduceMotion]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.6 + pop.value * 0.4 }],
    opacity: pop.value,
  }));

  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View style={[styles.badge, badgeStyle]}>
          <Check color={colors.limeInk} size={42} strokeWidth={3} />
        </Animated.View>
        <Text style={styles.title}>Camera roll glow-up complete!</Text>
        <Text style={styles.subtitle}>Look at you making space for new memories.</Text>
        <View style={styles.stats}>
          <StatTile label="Reviewed" value={session.progress.reviewed} accent={colors.electricBlue} />
          <StatTile label="Kept" value={session.progress.kept} accent={colors.freshLime} />
          <StatTile label="To Delete" value={session.pendingCount} accent={colors.vibrantCoral} />
        </View>
        {session.pendingCount > 0 ? (
          <Text style={styles.note}>
            Nothing is gone yet. Review your selections to delete them from your phone.
          </Text>
        ) : (
          <Text style={styles.note}>No photos are waiting to be deleted.</Text>
        )}
      </View>
      <View style={styles.actions}>
        <AnimatedButton
          label={session.pendingCount > 0 ? 'Review deletions' : 'Choose another album'}
          onPress={() => {
            if (session.pendingCount > 0) {
              router.replace('/review');
            } else {
              router.replace('/swipe');
            }
          }}
        />
        <AnimatedButton
          label="Start another cleanup"
          variant="ghost"
          onPress={() => {
            session.startAnotherCleanup();
            router.replace('/swipe');
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  badge: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: colors.freshLime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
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
  actions: {
    paddingHorizontal: 24,
    paddingBottom: 12,
    gap: 4,
  },
});
