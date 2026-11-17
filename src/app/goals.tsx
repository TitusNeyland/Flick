import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Screen } from '@/components/Screen';
import { Icon, type IconName } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { GOAL_TEMPLATES, goalProgress } from '@/domain/goals';
import type { CleanupGoal, GoalKind } from '@/domain/types';
import { useActivity } from '@/features/library/LibraryProvider';
import { lightImpact } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { formatCaptureDate, formatCount, formatDuration } from '@/utils/format';

// Short titles and captions from the approved Goals mockup.
const COPY: Record<GoalKind, { title: (target: number) => string; caption: string; icon: IconName; unit: string }> = {
  review: {
    title: (target) => `Review ${formatCount(target)} photos`,
    caption: 'A steady pass through your camera roll',
    icon: 'layers',
    unit: 'more to go',
  },
  screenshots: {
    title: (target) => `Clean ${formatCount(target)} screenshots`,
    caption: 'Find the clutter worth clearing',
    icon: 'images',
    unit: 'more to go',
  },
  session: {
    title: (target) => `${Math.round(target / 60)}-minute cleanup`,
    caption: 'One focused session',
    icon: 'clock',
    unit: 'left on your best run',
  },
};

function amount(goal: Pick<CleanupGoal, 'kind'>, value: number): string {
  return goal.kind === 'session' ? formatDuration(value) : formatCount(value);
}

export default function GoalsScreen() {
  const library = useActivity();
  const active = library.goals.filter((goal) => goal.completedAt == null);
  const done = library.goals.filter((goal) => goal.completedAt != null);
  const available = GOAL_TEMPLATES.filter((template) => !active.some((goal) => goal.kind === template.kind));

  const remove = (goal: CleanupGoal) => {
    Alert.alert('Remove this goal?', COPY[goal.kind].title(goal.target), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void library.removeGoal(goal.id) },
    ]);
  };

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader eyebrow="Little wins" title="Your goals" subtitle="Make progress at your own pace." />

        <View style={styles.body}>
          {active.map((goal, index) => {
            const value = goalProgress(goal, library.counters);
            const ratio = goal.target ? Math.min(1, value / goal.target) : 0;
            const percent = Math.round(ratio * 100);
            const remaining = Math.max(0, goal.target - value);
            const copy = COPY[goal.kind];
            return (
              <View key={goal.id} style={[styles.active, index === active.length - 1 && styles.activeLast]}>
                <View style={styles.activeHead}>
                  <Text style={styles.activeEyebrow}>ACTIVE GOAL</Text>
                  <Icon name="flag" size={20} color={colors.blue} />
                </View>
                <Text style={styles.activeTitle}>{copy.title(goal.target)}</Text>
                <View style={styles.count}>
                  <Text style={styles.countValue} numberOfLines={1}>
                    {amount(goal, value)}
                    <Text style={styles.countTarget}> / {amount(goal, goal.target)}</Text>
                  </Text>
                  <Text style={styles.percent}>{percent}% complete</Text>
                </View>
                <View
                  style={styles.track}
                  accessibilityRole="progressbar"
                  accessibilityValue={{ min: 0, max: 100, now: percent }}
                >
                  <View style={[styles.fill, { width: `${percent}%` }]} />
                </View>
                <Text style={styles.encourage}>
                  {remaining > 0 ? `${amount(goal, remaining)} ${copy.unit}. You've got this.` : 'All done. Nicely played.'}
                </Text>
                <Pressable
                  onPress={() => {
                    void lightImpact();
                    router.navigate('/swipe');
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
                >
                  <Text style={styles.buttonText}>Continue reviewing →</Text>
                </Pressable>
                <Pressable onPress={() => remove(goal)} accessibilityRole="button" hitSlop={10} style={styles.remove}>
                  <Text style={styles.removeText}>Remove goal</Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        {available.length > 0 ? (
          <>
            <SectionHeader title={active.length ? 'Explore more goals' : 'Pick a goal'} tight />
            <View style={styles.body}>
              {available.map((template) => {
                const copy = COPY[template.kind];
                return (
                  <Pressable
                    key={template.kind}
                    onPress={() => {
                      void lightImpact();
                      void library.addGoal(template.kind, template.target);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add goal: ${copy.title(template.target)}`}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <View style={styles.rowIcon}>
                      <Icon name={copy.icon} size={20} color={colors.blue} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle}>{copy.title(template.target)}</Text>
                      <Text style={styles.rowSub}>{copy.caption}</Text>
                    </View>
                    <Icon name="plus" size={20} color={colors.blue} />
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {done.length > 0 ? (
          <>
            <SectionHeader title="Completed" />
            <View style={styles.body}>
              {done.map((goal) => (
                <View key={goal.id} style={styles.row}>
                  <View style={[styles.rowIcon, styles.doneIcon]}>
                    <Icon name="checkCircle" size={20} color={colors.limeNoticeInk} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{COPY[goal.kind].title(goal.target)}</Text>
                    <Text style={styles.rowSub}>Done {formatCaptureDate(goal.completedAt ?? 0)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <View style={[styles.body, styles.foot]}>
          <Icon name="heart" size={17} color="#92959A" />
          <Text style={styles.footText}>Your goals are yours. No streaks, no pressure.</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: s(40),
  },
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  active: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#EFECE6',
    padding: s(19),
    borderRadius: s(18),
    marginBottom: s(10),
  },
  activeLast: {
    marginBottom: s(25),
  },
  activeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeEyebrow: {
    ...font(10, 'bold', { letterSpacing: 1, lineHeight: 12, color: colors.blue }),
  },
  activeTitle: {
    ...font(20, 'bold', { letterSpacing: -0.6, lineHeight: 24 }),
    marginVertical: s(17),
  },
  count: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: s(8),
    marginBottom: s(10),
  },
  countValue: {
    ...font(28, 'bold', { letterSpacing: -1, lineHeight: 34 }),
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  countTarget: {
    ...font(15, 'medium', { letterSpacing: 0, lineHeight: 34, color: '#A3A5AA' }),
  },
  percent: {
    ...font(11, 'bold', { lineHeight: 13.5, color: colors.blue }),
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: s(9),
    borderRadius: s(15),
    backgroundColor: colors.goalTrack,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: s(15),
    backgroundColor: colors.blue,
  },
  encourage: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#898B92' }),
    marginTop: s(13),
    marginBottom: s(16),
  },
  button: {
    backgroundColor: colors.blue,
    borderRadius: s(11),
    padding: s(13),
    alignItems: 'center',
  },
  buttonPressed: {
    backgroundColor: colors.blueDeep,
  },
  buttonText: {
    ...font(12, 'bold', { lineHeight: 14.5, color: colors.white }),
  },
  remove: {
    alignSelf: 'center',
    marginTop: s(12),
  },
  removeText: {
    ...font(10, 'semibold', { lineHeight: 12, color: '#8F9196' }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    backgroundColor: colors.surface,
    padding: s(14),
    borderRadius: s(13),
    marginBottom: s(10),
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowIcon: {
    width: s(38),
    height: s(38),
    borderRadius: s(10),
    backgroundColor: '#F1F2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneIcon: {
    backgroundColor: colors.limeNotice,
  },
  rowTitle: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
  },
  rowSub: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8F9196' }),
    marginTop: s(4),
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(7),
    marginTop: s(8),
  },
  footText: {
    ...font(10, 'regular', { lineHeight: 12, color: '#92959A' }),
    flex: 1,
  },
});
