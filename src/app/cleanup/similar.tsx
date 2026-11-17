import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';

import { AnalysisGate } from '@/components/cleanup/AnalysisGate';
import { EmptyState } from '@/components/EmptyState';
import { LibraryImage } from '@/components/LibraryImage';
import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useToast } from '@/components/ui/Toast';
import { QUALITY_SIGNAL_LABELS } from '@/domain/quality';
import { othersForReview } from '@/domain/selection';
import type { MediaAsset, QualitySignal, SimilaritySensitivity } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { lightImpact, selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCaptureDate, formatCount } from '@/utils/format';

function spanLabel(start: number, end: number): string {
  const minutes = Math.round((end - start) / 60_000);
  if (minutes < 1) {
    return 'Taken moments apart';
  }
  return `Taken over ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

interface CompareProps {
  /** Always at least two photos. */
  members: [MediaAsset, ...MediaAsset[]];
  suggestedId: string | null;
  signals: QualitySignal[];
  protectedIds: ReadonlySet<string>;
  onOpen: (asset: MediaAsset) => void;
  onApply: (result: { keepers: MediaAsset[]; toMark: MediaAsset[] }) => void;
}

/** One group at a time: a large view of the focused photo, with every member selectable below. */
function Compare({ members, suggestedId, signals, protectedIds, onOpen, onApply }: CompareProps) {
  const [keepers, setKeepers] = useState<Set<string>>(() => new Set(suggestedId ? [suggestedId] : []));
  const [focusedId, setFocusedId] = useState<string>(suggestedId ?? members[0].id);
  const focused = members.find((member) => member.id === focusedId) ?? members[0];

  const shielded = useMemo(() => {
    const ids = new Set<string>();
    for (const member of members) {
      if (protectedIds.has(member.id) || member.isFavorite) {
        ids.add(member.id);
      }
    }
    return ids;
  }, [members, protectedIds]);

  const choose = (id: string) => {
    void selectionHaptic();
    setFocusedId(id);
    setKeepers((prev) => {
      const next = new Set(prev);
      if (next.has(id) && id === focusedId) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const apply = (override: boolean) => {
    const plan = othersForReview(
      members.map((member) => member.id),
      keepers,
      shielded,
      override,
    );
    const byId = new Map(members.map((member) => [member.id, member]));
    const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((m): m is MediaAsset => Boolean(m));

    if (!override && plan.skipped.length > 0) {
      Alert.alert(
        `${countLabel(plan.skipped.length, 'photo')} stayed out`,
        'Protected and favorite photos are never marked for deletion unless you say so.',
        [
          {
            text: 'Leave them out',
            style: 'cancel',
            onPress: () => onApply({ keepers: pick([...keepers]), toMark: pick(plan.toMark) }),
          },
          { text: 'Include them', style: 'destructive', onPress: () => apply(true) },
        ],
      );
      return;
    }
    onApply({ keepers: pick([...keepers]), toMark: pick(plan.toMark) });
  };

  const othersCount = members.length - keepers.size;
  const disabled = keepers.size === 0;
  const label = disabled
    ? 'Pick at least one to keep'
    : othersCount > 0
      ? `Keep selected · Review ${othersCount === 1 ? '1 other' : `${othersCount} others`}`
      : 'Keep all of these';

  return (
    <View>
      <Pressable
        onPress={() => onOpen(focused)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open photo from ${formatCaptureDate(focused.creationTime)} full screen`}
        style={styles.main}
      >
        <LibraryImage photo={focused} contentFit="cover" priority="high" />
        {focused.id === suggestedId ? (
          <View style={styles.recommended}>
            <Icon name="sparkles" size={13} color={colors.keeperInk} />
            <Text style={styles.recommendedText}>Suggested keeper</Text>
          </View>
        ) : null}
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
        {members.map((member) => {
          const kept = keepers.has(member.id);
          return (
            <Pressable
              key={member.id}
              onPress={() => choose(member.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: kept }}
              accessibilityLabel={kept ? 'Keeping this photo' : 'Keep this photo'}
              style={styles.thumb}
            >
              <View style={styles.thumbClip}>
                <LibraryImage photo={member} contentFit="cover" priority="low" />
              </View>
              {kept ? (
                <>
                  <View style={styles.thumbRing} pointerEvents="none" />
                  <View style={styles.thumbCheck}>
                    <Icon name="check" size={14} color={colors.white} />
                  </View>
                </>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {signals.length > 0 ? (
        <View style={styles.specs}>
          {signals.map((signal) => (
            <View key={signal} style={styles.spec}>
              <Text style={styles.specText}>{QUALITY_SIGNAL_LABELS[signal]}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          void lightImpact();
          apply(false);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, disabled && styles.buttonDisabled]}
      >
        <Text style={[styles.buttonText, disabled && styles.buttonTextDisabled]}>{label}</Text>
      </Pressable>

      <View style={styles.safety}>
        <Icon name="shield" size={16} color="#858991" />
        <Text style={styles.safetyText}>
          {shielded.size > 0
            ? `${countLabel(shielded.size, 'favorite or protected photo', 'favorite or protected photos')} won't be marked unless you include ${shielded.size === 1 ? 'it' : 'them'}.`
            : 'Nothing is deleted without your approval.'}
        </Text>
      </View>
    </View>
  );
}

export default function SimilarScreen() {
  const library = useLibrary();
  const actions = useCleanupActions('Similar photos');
  const { toast, showToast } = useToast();

  const groups = useMemo(
    () =>
      library.similarGroups
        .filter((group) => !library.dismissedGroups.has(group.id))
        .map((group) => ({
          group,
          members: group.assetIds
            .map((id) => library.assetsById.get(id))
            .filter((m): m is MediaAsset => Boolean(m)),
        }))
        .filter(
          (entry): entry is typeof entry & { members: [MediaAsset, ...MediaAsset[]] } => entry.members.length >= 2,
        ),
    [library.assetsById, library.dismissedGroups, library.similarGroups],
  );
  const photoCount = groups.reduce((sum, entry) => sum + entry.members.length, 0);
  const current = groups[0];

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="Smart cleanup"
          title="Similar photos"
          subtitle="Pick your favorite. We'll queue the rest for review."
        />
        <View style={styles.gate}>
          <AnalysisGate feature="Similar photo grouping" hasResults={groups.length > 0}>
            <View style={styles.body}>
              <View style={styles.stats}>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{formatCount(groups.length)}</Text>
                  <Text style={styles.statLabel}>{groups.length === 1 ? 'photo group' : 'photo groups'}</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{formatCount(photoCount)}</Text>
                  <Text style={styles.statLabel}>photos to compare</Text>
                </View>
              </View>

              {groups.length > 0 ? (
                <Pressable
                  onPress={() => router.push('/cleanup/showdown')}
                  accessibilityRole="button"
                  accessibilityLabel="Open Shot Showdown to compare these two at a time"
                  style={({ pressed }) => [styles.showdown, pressed && styles.showdownPressed]}
                >
                  <View style={styles.showdownIcon}>
                    <Icon name="sparkles" size={18} color={colors.keeperInk} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.showdownTitle}>Shot Showdown</Text>
                    <Text style={styles.showdownSub}>Compare two at a time with sharpness, exposure and size side by side.</Text>
                  </View>
                  <Icon name="chevronRight" size={16} color={colors.white} />
                </Pressable>
              ) : null}

              {current ? (
                <>
                  <View style={styles.groupHead}>
                    <View style={styles.flex}>
                      <Text style={styles.groupTitle}>
                        {current.group.kind === 'burst' ? 'Burst' : 'Group'} 1 of {formatCount(groups.length)}
                      </Text>
                      <Text style={styles.groupSub}>
                        {spanLabel(current.group.startTime, current.group.endTime)} ·{' '}
                        {formatCaptureDate(current.group.startTime)}
                      </Text>
                    </View>
                    <View style={styles.pill}>
                      <Text style={styles.pillText}>{countLabel(current.members.length, 'photo')}</Text>
                    </View>
                  </View>

                  <Compare
                    key={current.group.id}
                    members={current.members}
                    suggestedId={current.group.suggestion?.assetId ?? null}
                    signals={current.group.suggestion?.signals ?? []}
                    protectedIds={library.protectedIds}
                    onOpen={actions.openPreview}
                    onApply={({ keepers, toMark }) => {
                      actions.keep(keepers);
                      actions.markForDeletion(toMark);
                      void library.dismissGroup(current.group.id);
                      if (toMark.length > 0) {
                        showToast({
                          text: `${countLabel(toMark.length, 'photo')} added to your deletion review`,
                          actionLabel: 'Review',
                          onAction: () => router.push('/review'),
                        });
                      }
                    }}
                  />

                  <Pressable
                    onPress={() => void library.dismissGroup(current.group.id)}
                    accessibilityRole="button"
                    hitSlop={10}
                    style={styles.skip}
                  >
                    <Text style={styles.skipText}>Skip this group</Text>
                  </Pressable>
                </>
              ) : (
                <View style={styles.empty}>
                  <EmptyState
                    icon={<CheckCircle2 color={colors.limeInk} size={32} strokeWidth={2.4} />}
                    title="No similar sets right now."
                    subtitle="Try Loose if you'd like Flick to group more shots together."
                  />
                </View>
              )}

              <Text style={styles.sensitivityLabel}>HOW ALIKE PHOTOS NEED TO BE</Text>
              <SegmentedControl<SimilaritySensitivity>
                flush
                value={library.settings.similaritySensitivity}
                onChange={(value) => void library.updateSettings({ similaritySensitivity: value })}
                accessibilityLabel="How similar photos need to be"
                options={[
                  { value: 'strict', label: 'Strict' },
                  { value: 'balanced', label: 'Balanced' },
                  { value: 'loose', label: 'Loose' },
                ]}
              />
            </View>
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
    minHeight: s(260),
  },
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  stats: {
    flexDirection: 'row',
    gap: s(10),
    marginTop: -s(5),
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: s(13),
    borderRadius: s(13),
    borderWidth: 1,
    borderColor: '#EFEDE9',
  },
  statValue: {
    ...font(22, 'bold', { letterSpacing: -0.7, lineHeight: 26.5 }),
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8B8E95' }),
  },
  showdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    backgroundColor: colors.blue,
    borderRadius: s(14),
    padding: s(12),
    marginTop: s(12),
  },
  showdownPressed: {
    backgroundColor: colors.blueDeep,
  },
  showdownIcon: {
    width: s(34),
    height: s(34),
    borderRadius: s(10),
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showdownTitle: {
    ...font(12, 'bold', { lineHeight: 15, color: colors.white }),
  },
  showdownSub: {
    ...font(10, 'regular', { lineHeight: 13, color: colors.blueOnBlue }),
    marginTop: s(2),
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(10),
    marginTop: s(20),
    marginBottom: s(12),
  },
  groupTitle: {
    ...font(15, 'bold', { lineHeight: 18 }),
  },
  groupSub: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#858991' }),
    marginTop: s(3),
  },
  pill: {
    backgroundColor: '#EFEDFF',
    paddingVertical: s(6),
    paddingHorizontal: s(9),
    borderRadius: s(8),
  },
  pillText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blue }),
  },
  main: {
    height: s(255),
    borderRadius: s(15),
    overflow: 'hidden',
    backgroundColor: '#DDDDDD',
  },
  recommended: {
    position: 'absolute',
    left: s(10),
    bottom: s(10),
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    backgroundColor: colors.lime,
    borderRadius: s(9),
    paddingVertical: s(8),
    paddingHorizontal: s(10),
  },
  recommendedText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.keeperInk }),
  },
  thumbs: {
    gap: s(8),
    marginTop: s(12),
    marginBottom: s(10),
  },
  thumb: {
    width: s(65),
    height: s(65),
  },
  thumbClip: {
    flex: 1,
    borderRadius: s(11),
    overflow: 'hidden',
    backgroundColor: colors.surfaceSunken,
  },
  thumbRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: s(11),
    borderWidth: 3,
    borderColor: colors.blue,
  },
  thumbCheck: {
    position: 'absolute',
    right: s(3),
    top: s(3),
    padding: s(2),
    borderRadius: s(10),
    backgroundColor: colors.blue,
  },
  specs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(7),
    marginBottom: s(12),
  },
  spec: {
    backgroundColor: colors.limeChip,
    paddingVertical: s(6),
    paddingHorizontal: s(8),
    borderRadius: s(7),
  },
  specText: {
    ...font(9, 'semibold', { lineHeight: 11, color: colors.limeChipInk }),
  },
  button: {
    backgroundColor: colors.blue,
    borderRadius: s(12),
    padding: s(14),
    alignItems: 'center',
  },
  buttonPressed: {
    backgroundColor: colors.blueDeep,
  },
  buttonDisabled: {
    backgroundColor: colors.disabled,
  },
  buttonText: {
    ...font(12, 'bold', { lineHeight: 14.5, color: colors.white }),
  },
  buttonTextDisabled: {
    color: colors.disabledText,
  },
  safety: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(7),
    marginTop: s(15),
  },
  safetyText: {
    ...font(10, 'regular', { lineHeight: 13, color: '#858991' }),
    flex: 1,
  },
  skip: {
    alignSelf: 'center',
    marginTop: s(18),
  },
  skipText: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.textSecondary }),
  },
  empty: {
    minHeight: s(300),
    paddingTop: s(20),
  },
  sensitivityLabel: {
    ...font(9, 'bold', { letterSpacing: 1, lineHeight: 11, color: '#989BA0' }),
    marginTop: s(26),
    marginBottom: s(8),
  },
});
