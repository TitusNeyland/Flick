import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { FileText, Heart, ShieldCheck, Trophy } from 'lucide-react-native';

import type { RescueCandidate, RescueReason } from '@/domain/memoryRescue';
import type { MediaAsset } from '@/domain/types';
import { lightImpact } from '@/services/haptics';
import { colors, font, s } from '@/theme';
import { countLabel, formatCaptureDate, formatCount, formatDayKey } from '@/utils/format';

import { LibraryImage } from '../LibraryImage';
import { Icon } from '../ui/Icon';

export function rescueReasonLabel(reason: RescueReason): string {
  switch (reason.kind) {
    case 'protected':
      return 'A protected memory';
    case 'favorite':
      return 'From your favorites';
    case 'collection':
      return `In your ${reason.name} collection`;
    case 'album':
      return `In your ${reason.title} album`;
    case 'document':
      return 'Looks like a document';
    case 'textScreenshot':
      return 'Screenshot with readable text';
    case 'showdownKeeper':
      return 'You picked this as a keeper in Showdown';
    case 'rescuedBefore':
      return 'You saved this one before';
    case 'lastFromDay':
      return `Everything from ${formatDayKey(reason.day)} is in this batch`;
    case 'busyDay':
      return `From a big day: ${formatCount(reason.count)} shots on ${formatDayKey(reason.day)}`;
  }
}

function ReasonIcon({ reason }: { reason: RescueReason }) {
  switch (reason.kind) {
    case 'favorite':
      return <Heart color={colors.coral} size={12} fill={colors.coral} />;
    case 'protected':
      return <ShieldCheck color={colors.limeInk} size={12} strokeWidth={2.6} />;
    case 'document':
    case 'textScreenshot':
      return <FileText color={colors.yellowInk} size={12} strokeWidth={2.4} />;
    case 'showdownKeeper':
      return <Trophy color={colors.yellowInk} size={12} strokeWidth={2.4} />;
    default:
      return <View style={styles.dot} />;
  }
}

interface WorthAnotherLookProps {
  candidates: RescueCandidate[];
  assetsById: ReadonlyMap<string, MediaAsset>;
  onKeep: (assetId: string) => void;
  onProtect: (assetId: string) => void;
  onOpen: (asset: MediaAsset) => void;
}

/**
 * "Worth another look": an inline, non-blocking strip at the top of Review. Each card names the
 * verifiable reason it was flagged, and the user can keep, protect, preview, or simply scroll on.
 */
export function WorthAnotherLook({ candidates, assetsById, onKeep, onProtect, onOpen }: WorthAnotherLookProps) {
  if (candidates.length === 0) {
    return null;
  }
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <View style={styles.head}>
        <Icon name="shield" size={16} color={colors.limeNoticeInk} />
        <Text style={styles.title}>Worth another look</Text>
        <Text style={styles.count}>{countLabel(candidates.length, 'photo')}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {candidates.map((candidate) => {
          const asset = assetsById.get(candidate.assetId);
          if (!asset) {
            return null;
          }
          const reason = candidate.reasons[0]!;
          return (
            <Animated.View key={candidate.assetId} layout={LinearTransition} exiting={FadeOut.duration(160)} style={styles.card}>
              <Pressable
                onPress={() => onOpen(asset)}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Preview photo from ${formatCaptureDate(asset.creationTime)}`}
                style={styles.photo}
              >
                <LibraryImage photo={asset} contentFit="cover" priority="low" />
              </Pressable>
              <View style={styles.reason}>
                <ReasonIcon reason={reason} />
                <Text style={styles.reasonText} numberOfLines={2}>
                  {rescueReasonLabel(reason)}
                  {candidate.reasons.length > 1 ? ` +${candidate.reasons.length - 1}` : ''}
                </Text>
              </View>
              <View style={styles.actions}>
                <Pressable
                  onPress={() => {
                    void lightImpact();
                    onKeep(candidate.assetId);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Keep, remove from this deletion"
                  style={[styles.button, styles.keep]}
                >
                  <Text style={styles.keepText}>Keep</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void lightImpact();
                    onProtect(candidate.assetId);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Protect, keep it out of future deletions"
                  style={[styles.button, styles.protect]}
                >
                  <ShieldCheck color={colors.limeInk} size={13} strokeWidth={2.6} />
                  <Text style={styles.protectText}>Protect</Text>
                </Pressable>
              </View>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const CARD = s(128);

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.limeNotice,
    borderRadius: s(14),
    paddingTop: s(12),
    paddingBottom: s(12),
    marginBottom: s(14),
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(12),
    marginBottom: s(10),
  },
  title: {
    ...font(12, 'bold', { lineHeight: 15, color: colors.limeNoticeInk }),
    flex: 1,
  },
  count: {
    ...font(10, 'regular', { lineHeight: 12, color: colors.limeNoticeInk }),
    fontVariant: ['tabular-nums'],
  },
  strip: {
    paddingHorizontal: s(12),
    gap: s(10),
  },
  card: {
    width: CARD,
    backgroundColor: colors.surface,
    borderRadius: s(12),
    overflow: 'hidden',
  },
  photo: {
    width: CARD,
    height: CARD,
    backgroundColor: colors.surfaceSunken,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(5),
    paddingHorizontal: s(8),
    paddingTop: s(8),
    minHeight: s(38),
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 4,
    marginHorizontal: 3,
    backgroundColor: colors.yellow,
  },
  reasonText: {
    ...font(10, 'semibold', { lineHeight: 13 }),
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: s(6),
    padding: s(8),
  },
  button: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(3),
    minHeight: s(30),
    borderRadius: s(8),
  },
  keep: {
    backgroundColor: colors.blueTint,
  },
  keepText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blue }),
  },
  protect: {
    backgroundColor: colors.limeTint,
  },
  protectText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.limeInk }),
  },
});
