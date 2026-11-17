import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { CheckCircle2, Trophy } from 'lucide-react-native';

import { AnalysisGate } from '@/components/cleanup/AnalysisGate';
import { EmptyState } from '@/components/EmptyState';
import { LibraryImage } from '@/components/LibraryImage';
import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useToast } from '@/components/ui/Toast';
import {
  canUndo,
  compareCandidates,
  createShowdown,
  currentPair,
  explainSuggestion,
  isComplete,
  keepBoth,
  pick,
  progress,
  showdownResult,
  undo,
  type Indicator,
  type ShowdownState,
} from '@/domain/showdown';
import type { MediaAsset, SimilarPhotoGroup } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { lightImpact, selectionHaptic, successHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCaptureDate, formatCount, formatTime } from '@/utils/format';

interface Entry {
  group: SimilarPhotoGroup;
  members: MediaAsset[];
}

function IndicatorRows({ rows }: { rows: Indicator[] }) {
  return (
    <View style={styles.indicators}>
      {rows.map((row) => (
        <View key={row.key} style={styles.indicator}>
          <Text style={[styles.indicatorLabel, row.leads && styles.leads]} numberOfLines={1}>
            {row.label}
          </Text>
          <Text style={[styles.indicatorValue, row.leads && styles.leads]} numberOfLines={1}>
            {row.value ?? 'Not measured'}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Two photos with one shared pinch/pan, so the same spot can be inspected on both at once. */
function CompareZoom({ a, b, height }: { a: MediaAsset; b: MediaAsset; height: number }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const reset = useCallback(() => {
    'worklet';
    scale.value = withTiming(1);
    savedScale.value = 1;
    tx.value = withTiming(0);
    ty.value = withTiming(0);
    savedX.value = 0;
    savedY.value = 0;
  }, [savedScale, savedX, savedY, scale, tx, ty]);

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onUpdate((event) => {
          scale.value = Math.min(5, Math.max(1, savedScale.value * event.scale));
        })
        .onEnd(() => {
          savedScale.value = scale.value;
          if (scale.value <= 1.05) {
            reset();
          }
        }),
    [reset, savedScale, scale],
  );
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minPointers(1)
        .onUpdate((event) => {
          if (scale.value <= 1) {
            return;
          }
          tx.value = savedX.value + event.translationX;
          ty.value = savedY.value + event.translationY;
        })
        .onEnd(() => {
          savedX.value = tx.value;
          savedY.value = ty.value;
        }),
    [savedX, savedY, scale, tx, ty],
  );
  const doubleTap = useMemo(
    () =>
      Gesture.Tap()
        .numberOfTaps(2)
        .onEnd(() => {
          if (scale.value > 1.2) {
            reset();
          } else {
            scale.value = withTiming(2.5);
            savedScale.value = 2.5;
          }
        }),
    [reset, savedScale, scale],
  );
  const gesture = useMemo(() => Gesture.Simultaneous(pinch, pan, doubleTap), [doubleTap, pan, pinch]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.zoomPair, { height }]}>
        {[a, b].map((asset) => (
          <View key={asset.id} style={styles.zoomCell}>
            <Animated.View style={[styles.fill, style]}>
              <LibraryImage photo={asset} contentFit="contain" priority="high" />
            </Animated.View>
          </View>
        ))}
      </View>
    </GestureDetector>
  );
}

export default function ShowdownScreen() {
  const { group: targetGroupId } = useLocalSearchParams<{ group?: string }>();
  const library = useLibrary();
  const session = useSession();
  const actions = useCleanupActions('Shot Showdown');
  const { toast, showToast } = useToast(24);
  const { width } = useWindowDimensions();
  const [state, setState] = useState<ShowdownState | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  // Groups finished on this screen. Saving the result is async, so without this the group just
  // decided would briefly come back as "next" before the library state catches up.
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());
  const settle = useCallback((id: string, done: boolean) => {
    setSettled((prev) => {
      const next = new Set(prev);
      if (done) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const entries = useMemo<Entry[]>(
    () =>
      library.similarGroups
        .filter(
          (group) =>
            !settled.has(group.id) && !library.dismissedGroups.has(group.id) && !library.showdownResults.has(group.id),
        )
        .map((group) => ({
          group,
          members: group.assetIds
            .map((id) => library.assetsById.get(id))
            .filter((m): m is MediaAsset => Boolean(m)),
        }))
        .filter((entry) => entry.members.length >= 2)
        .sort((a, b) => (a.group.id === targetGroupId ? -1 : b.group.id === targetGroupId ? 1 : 0)),
    [library.assetsById, library.dismissedGroups, library.showdownResults, library.similarGroups, settled, targetGroupId],
  );

  const current = useMemo(
    () => entries.find((entry) => entry.group.id === groupId) ?? entries[0] ?? null,
    [entries, groupId],
  );

  // Start a fresh tournament whenever the group on screen changes.
  useEffect(() => {
    if (!current) {
      setState(null);
      return;
    }
    if (groupId !== current.group.id) {
      setGroupId(current.group.id);
      setState(createShowdown(current.group.assetIds, current.group.suggestion?.assetId ?? null));
      setZoom(false);
    }
  }, [current, groupId]);

  const commit = useCallback(
    (finished: ShowdownState, entry: Entry) => {
      const { keeperIds, loserIds } = showdownResult(finished);
      const byId = new Map(entry.members.map((member) => [member.id, member]));
      const keepers = keeperIds.map((id) => byId.get(id)).filter((m): m is MediaAsset => Boolean(m));
      const losers = loserIds.map((id) => byId.get(id)).filter((m): m is MediaAsset => Boolean(m));
      const shielded = losers.filter((loser) => library.protectedIds.has(loser.id));
      const toMark = losers.filter((loser) => !library.protectedIds.has(loser.id));

      settle(entry.group.id, true);
      actions.keep(keepers);
      actions.markForDeletion(toMark);
      void library.recordShowdown({ groupId: entry.group.id, keeperIds, loserIds, decidedAt: Date.now() });
      void library.dismissGroup(entry.group.id);
      void successHaptic();
      setDoneCount((count) => count + 1);

      const parts = [`${countLabel(keepers.length, 'keeper')} kept`];
      if (toMark.length > 0) {
        parts.push(`${formatCount(toMark.length)} sent to deletion review`);
      }
      if (shielded.length > 0) {
        parts.push(`${formatCount(shielded.length)} protected, left alone`);
      }
      showToast({
        text: parts.join(' · '),
        actionLabel: 'Undo',
        onAction: () => {
          session.unmarkMany([...keepers, ...toMark].map((asset) => asset.id));
          void library.clearShowdown(entry.group.id);
          void library.restoreGroup(entry.group.id);
          settle(entry.group.id, false);
          setDoneCount((count) => Math.max(0, count - 1));
          setGroupId(null);
        },
      });
    },
    [actions, library, session, settle, showToast],
  );

  const apply = (next: ShowdownState) => {
    if (!current) {
      return;
    }
    if (isComplete(next)) {
      commit(next, current);
      setGroupId(null);
      return;
    }
    setState(next);
  };

  const pair = state ? currentPair(state) : null;
  const champion = pair ? library.assetsById.get(pair.champion) : undefined;
  const challenger = pair ? library.assetsById.get(pair.challenger) : undefined;
  const indicators = useMemo(
    () => (champion && challenger ? compareCandidates(champion, challenger, library.analyses, formatTime) : null),
    [challenger, champion, library.analyses],
  );
  const suggestion = current?.group.suggestion ?? null;
  const explanation = suggestion ? explainSuggestion(suggestion.signals) : '';
  const cardWidth = (width - gutter * 2 - s(10)) / 2;
  const cardHeight = cardWidth * 1.25;

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="Shot Showdown"
          title="Which one's the keeper?"
          subtitle="Tap the better shot. The other one goes to your deletion review, never straight to the bin."
        />
        <View style={styles.gate}>
          <AnalysisGate feature="Shot Showdown" hasResults={entries.length > 0}>
            {current && state && pair && champion && challenger && indicators ? (
              <View style={styles.body}>
                <View style={styles.groupHead}>
                  <View style={styles.flex}>
                    <Text style={styles.groupTitle}>
                      {current.group.kind === 'burst' ? 'Burst' : 'Similar shots'} · {formatCaptureDate(current.group.startTime)}
                    </Text>
                    <Text style={styles.groupSub}>
                      Round {progress(state).round} of {progress(state).total} · {countLabel(current.members.length, 'photo')} ·{' '}
                      {formatCount(entries.length)} {entries.length === 1 ? 'group' : 'groups'} left
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      void selectionHaptic();
                      setZoom((value) => !value);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: zoom }}
                    accessibilityLabel={zoom ? 'Back to picking' : 'Compare closer with a shared zoom'}
                    style={[styles.pill, zoom && styles.pillOn]}
                  >
                    <Text style={[styles.pillText, zoom && styles.pillTextOn]}>{zoom ? 'Done' : 'Compare closer'}</Text>
                  </Pressable>
                </View>

                {zoom ? (
                  <View>
                    <CompareZoom a={champion} b={challenger} height={cardHeight} />
                    <Text style={styles.hint}>Pinch, drag or double-tap. Both photos move together.</Text>
                  </View>
                ) : (
                  <Animated.View key={`${pair.champion}-${pair.challenger}`} entering={FadeIn.duration(180)} style={styles.pair}>
                    {[champion, challenger].map((asset, index) => {
                      const suggested = suggestion?.assetId === asset.id;
                      const rows = index === 0 ? indicators.a : indicators.b;
                      const keeperSoFar = state.keeperIds.includes(asset.id);
                      return (
                        <View key={asset.id} style={{ width: cardWidth }}>
                          <Pressable
                            onPress={() => {
                              void lightImpact();
                              apply(pick(state, asset.id));
                            }}
                            onLongPress={() => actions.openPreview(asset)}
                            delayLongPress={320}
                            accessibilityRole="button"
                            accessibilityLabel={`${index === 0 ? 'Current keeper' : 'Challenger'}, taken ${formatTime(asset.creationTime)}. Choose this one`}
                            accessibilityHint="Touch and hold to open full screen"
                            style={[styles.card, { height: cardHeight }]}
                          >
                            <LibraryImage photo={asset} contentFit="cover" priority="high" />
                            {suggested ? (
                              <View style={styles.suggested}>
                                <Icon name="sparkles" size={12} color={colors.keeperInk} />
                                <Text style={styles.suggestedText}>Suggested</Text>
                              </View>
                            ) : null}
                            {keeperSoFar && state.keeperIds.length > 1 ? (
                              <View style={styles.keeperBadge}>
                                <Trophy color={colors.yellowInk} size={11} strokeWidth={2.4} />
                                <Text style={styles.keeperBadgeText}>Keeping</Text>
                              </View>
                            ) : null}
                            {library.protectedIds.has(asset.id) ? (
                              <View style={styles.shield}>
                                <Icon name="shield" size={12} color={colors.keeperInk} />
                              </View>
                            ) : null}
                          </Pressable>
                          <IndicatorRows rows={rows} />
                        </View>
                      );
                    })}
                  </Animated.View>
                )}

                {explanation && suggestion && (suggestion.assetId === champion.id || suggestion.assetId === challenger.id) ? (
                  <View style={styles.why}>
                    <Icon name="sparkles" size={14} color={colors.limeChipInk} />
                    <Text style={styles.whyText}>Suggested keeper: {explanation}</Text>
                  </View>
                ) : null}

                <View style={styles.actionsRow}>
                  <Pressable
                    onPress={() => {
                      void lightImpact();
                      apply(keepBoth(state));
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryText}>Keep both</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void selectionHaptic();
                      setState(undo(state));
                    }}
                    disabled={!canUndo(state)}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canUndo(state) }}
                    style={({ pressed }) => [styles.secondary, pressed && styles.pressed, !canUndo(state) && styles.disabled]}
                  >
                    <Icon name="undo" size={16} color={colors.iconMuted} />
                    <Text style={styles.secondaryText}>Undo</Text>
                  </Pressable>
                </View>
                <Pressable
                  onPress={() => {
                    settle(current.group.id, true);
                    void library.dismissGroup(current.group.id);
                    setGroupId(null);
                  }}
                  accessibilityRole="button"
                  hitSlop={10}
                  style={styles.skip}
                >
                  <Text style={styles.skipText}>Skip this group</Text>
                </Pressable>
                <View style={styles.safety}>
                  <Icon name="shield" size={16} color="#858991" />
                  <Text style={styles.safetyText}>
                    Keepers are marked as kept. The others wait in your deletion review. Protected photos are never marked.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.empty}>
                <EmptyState
                  icon={<CheckCircle2 color={colors.limeInk} size={32} strokeWidth={2.4} />}
                  title={doneCount > 0 ? 'Every showdown is settled.' : 'No similar shots to compare right now.'}
                  subtitle={
                    doneCount > 0
                      ? `${countLabel(doneCount, 'group')} decided this round. The runners-up are waiting in your review.`
                      : 'Showdowns appear when Flick finds photos taken moments apart that look alike.'
                  }
                  actionLabel={actions.pendingCount > 0 ? 'Review deletions' : undefined}
                  onAction={actions.pendingCount > 0 ? () => router.push('/review') : undefined}
                  secondaryLabel={library.dismissedGroups.size > 0 ? 'Bring back skipped groups' : undefined}
                  onSecondary={library.dismissedGroups.size > 0 ? () => void library.resetDismissed() : undefined}
                />
              </View>
            )}
          </AnalysisGate>
        </View>
      </ScrollView>
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    flexGrow: 1,
    paddingBottom: s(40),
  },
  gate: {
    flexGrow: 1,
    minHeight: s(300),
  },
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.4,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginTop: -s(4),
    marginBottom: s(12),
  },
  groupTitle: {
    ...font(15, 'bold', { lineHeight: 18 }),
  },
  groupSub: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#858991' }),
    marginTop: s(3),
    fontVariant: ['tabular-nums'],
  },
  pill: {
    backgroundColor: '#EFEDFF',
    paddingVertical: s(7),
    paddingHorizontal: s(10),
    borderRadius: s(9),
  },
  pillOn: {
    backgroundColor: colors.blue,
  },
  pillText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blue }),
  },
  pillTextOn: {
    color: colors.white,
  },
  pair: {
    flexDirection: 'row',
    gap: s(10),
  },
  card: {
    borderRadius: s(15),
    overflow: 'hidden',
    backgroundColor: colors.letterbox,
  },
  suggested: {
    position: 'absolute',
    left: s(8),
    bottom: s(8),
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    backgroundColor: colors.lime,
    borderRadius: s(8),
    paddingVertical: s(6),
    paddingHorizontal: s(8),
  },
  suggestedText: {
    ...font(9, 'bold', { lineHeight: 11, color: colors.keeperInk }),
  },
  keeperBadge: {
    position: 'absolute',
    right: s(8),
    bottom: s(8),
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
    backgroundColor: colors.yellow,
    borderRadius: s(8),
    paddingVertical: s(5),
    paddingHorizontal: s(7),
  },
  keeperBadgeText: {
    ...font(9, 'bold', { lineHeight: 11, color: colors.yellowInk }),
  },
  shield: {
    position: 'absolute',
    left: s(8),
    top: s(8),
    padding: s(5),
    borderRadius: s(8),
    backgroundColor: colors.lime,
  },
  indicators: {
    marginTop: s(8),
    gap: s(4),
  },
  indicator: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: s(6),
  },
  indicatorLabel: {
    ...font(9, 'regular', { lineHeight: 12, color: '#8A8D92' }),
  },
  indicatorValue: {
    ...font(9, 'semibold', { lineHeight: 12 }),
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  leads: {
    color: colors.limeChipInk,
  },
  zoomPair: {
    flexDirection: 'row',
    gap: s(6),
  },
  zoomCell: {
    flex: 1,
    borderRadius: s(12),
    overflow: 'hidden',
    backgroundColor: colors.letterbox,
  },
  hint: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.textMuted }),
    textAlign: 'center',
    marginTop: s(8),
  },
  why: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(6),
    backgroundColor: colors.limeChip,
    borderRadius: s(10),
    padding: s(10),
    marginTop: s(12),
  },
  whyText: {
    ...font(10, 'semibold', { lineHeight: 14, color: colors.limeChipInk }),
    flex: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: s(8),
    marginTop: s(14),
  },
  secondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(6),
    minHeight: s(44),
    borderRadius: s(12),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
  },
  skip: {
    alignSelf: 'center',
    marginTop: s(14),
  },
  skipText: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.textSecondary }),
  },
  safety: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(7),
    marginTop: s(16),
  },
  safetyText: {
    ...font(10, 'regular', { lineHeight: 13, color: '#858991' }),
    flex: 1,
  },
  empty: {
    minHeight: s(320),
    paddingTop: s(20),
  },
});
