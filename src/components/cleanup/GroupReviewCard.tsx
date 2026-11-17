import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { Check, Heart, ShieldCheck, Sparkles } from 'lucide-react-native';

import { QUALITY_SIGNAL_LABELS } from '@/domain/quality';
import { othersForReview } from '@/domain/selection';
import { formatBytes } from '@/domain/storage';
import type { MediaAsset, QualitySignal } from '@/domain/types';
import { colors, radii, shadows, typography } from '@/theme';
import { countLabel, formatCaptureDate, formatTime } from '@/utils/format';

import { AnimatedButton } from '../AnimatedButton';
import { Thumb } from '../ui/Thumb';

export interface GroupReviewResult {
  keepers: MediaAsset[];
  toMark: MediaAsset[];
}

interface GroupReviewCardProps {
  title: string;
  subtitle?: string;
  members: MediaAsset[];
  suggestedId: string | null;
  suggestionLabel: string;
  signals?: QualitySignal[];
  protectedIds: ReadonlySet<string>;
  markedIds: ReadonlySet<string>;
  onOpen: (asset: MediaAsset) => void;
  onApply: (result: GroupReviewResult) => void;
  onSkip: () => void;
}

const CARD_WIDTH = 210;

export function GroupReviewCard({
  title,
  subtitle,
  members,
  suggestedId,
  suggestionLabel,
  signals = [],
  protectedIds,
  markedIds,
  onOpen,
  onApply,
  onSkip,
}: GroupReviewCardProps) {
  const [keepers, setKeepers] = useState<Set<string>>(() => new Set(suggestedId ? [suggestedId] : []));

  const shielded = useMemo(() => {
    const ids = new Set<string>();
    for (const member of members) {
      if (protectedIds.has(member.id) || member.isFavorite) {
        ids.add(member.id);
      }
    }
    return ids;
  }, [members, protectedIds]);

  const toggle = (id: string) => {
    setKeepers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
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
          {
            text: 'Include them',
            style: 'destructive',
            onPress: () => apply(true),
          },
        ],
      );
      return;
    }
    onApply({ keepers: pick([...keepers]), toMark: pick(plan.toMark) });
  };

  const othersCount = members.length - keepers.size;

  return (
    <Animated.View layout={LinearTransition} exiting={FadeOut.duration(200)} style={[styles.card, shadows.soft]}>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel}>
        {members.map((member) => {
          const kept = keepers.has(member.id);
          const suggested = member.id === suggestedId;
          const isProtected = protectedIds.has(member.id);
          return (
            <View key={member.id} style={styles.member}>
              <View>
                <Thumb
                  asset={member}
                  size={CARD_WIDTH}
                  radius={radii.md}
                  isProtected={isProtected}
                  label={markedIds.has(member.id) ? 'Marked' : undefined}
                  onPress={() => onOpen(member)}
                  accessibilityLabel={`Open photo from ${formatCaptureDate(member.creationTime)}`}
                />
                {suggested ? (
                  <View style={styles.suggested}>
                    <Sparkles color={colors.yellowInk} size={12} strokeWidth={2.6} />
                    <Text style={styles.suggestedText}>{suggestionLabel}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.memberMeta}>
                <View style={styles.flex}>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaStrong}>
                      {member.width}×{member.height}
                    </Text>
                    {member.isFavorite ? (
                      <Heart color={colors.coral} size={12} fill={colors.coral} accessibilityLabel="Favorite" />
                    ) : null}
                  </View>
                  <Text style={styles.meta}>
                    {member.fileSize != null ? formatBytes(member.fileSize) : 'Size unavailable'} ·{' '}
                    {formatTime(member.creationTime)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => toggle(member.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: kept }}
                  accessibilityLabel={kept ? 'Keeping this photo' : 'Keep this photo'}
                  hitSlop={8}
                  style={[styles.keep, kept && styles.keepOn]}
                >
                  {kept ? <Check color={colors.limeInk} size={14} strokeWidth={3} /> : null}
                  <Text style={[styles.keepText, kept && styles.keepTextOn]}>{kept ? 'Keeping' : 'Keep'}</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {signals.length > 0 ? (
        <View style={styles.reasons}>
          {signals.map((signal) => (
            <View key={signal} style={styles.reason}>
              <Text style={styles.reasonText}>{QUALITY_SIGNAL_LABELS[signal]}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {shielded.size > 0 ? (
        <View style={styles.shieldNote}>
          <ShieldCheck color={colors.limeInk} size={14} strokeWidth={2.4} />
          <Text style={styles.shieldText}>
            {countLabel(shielded.size, 'favorite or protected photo', 'favorite or protected photos')} won&apos;t be
            marked unless you include them.
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <AnimatedButton
          label={
            keepers.size === 0
              ? 'Pick at least one to keep'
              : othersCount > 0
                ? `Keep selected, review ${othersCount === 1 ? 'the other' : `${othersCount} others`}`
                : 'Keep all of these'
          }
          disabled={keepers.size === 0}
          onPress={() => apply(false)}
        />
        <AnimatedButton label="Skip for now" variant="ghost" onPress={onSkip} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    marginHorizontal: 20,
    paddingVertical: 18,
  },
  head: {
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  title: {
    ...typography.cardTitle,
  },
  subtitle: {
    ...typography.caption,
    marginTop: 2,
  },
  carousel: {
    paddingHorizontal: 18,
    gap: 12,
  },
  member: {
    width: CARD_WIDTH,
    gap: 10,
  },
  memberMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flex: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaStrong: {
    ...typography.captionStrong,
    fontVariant: ['tabular-nums'],
  },
  meta: {
    ...typography.caption,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  keep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceSunken,
  },
  keepOn: {
    backgroundColor: colors.lime,
  },
  keepText: {
    ...typography.captionStrong,
  },
  keepTextOn: {
    color: colors.limeInk,
  },
  suggested: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.yellow,
  },
  suggestedText: {
    ...typography.captionStrong,
    fontSize: 11,
    lineHeight: 14,
    color: colors.yellowInk,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 18,
    marginTop: 14,
  },
  reason: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.yellowTint,
  },
  reasonText: {
    ...typography.captionStrong,
    fontSize: 12,
    color: colors.yellowInk,
  },
  shieldNote: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'flex-start',
    paddingHorizontal: 18,
    marginTop: 12,
  },
  shieldText: {
    ...typography.caption,
    flex: 1,
    color: colors.limeInk,
  },
  actions: {
    paddingHorizontal: 18,
    marginTop: 14,
  },
});
