import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Sparkles } from 'lucide-react-native';

import { EmptyState } from '@/components/EmptyState';
import { LibraryImage } from '@/components/LibraryImage';
import { WorthAnotherLook } from '@/components/review/MemoryRescue';
import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { PhotoActionSheet } from '@/components/ui/PhotoActionSheet';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useToast } from '@/components/ui/Toast';
import { keepReasonLabel } from '@/domain/keepRules';
import { findRescueCandidates } from '@/domain/memoryRescue';
import { formatBytes } from '@/domain/storage';
import { countByDay } from '@/domain/timeline';
import type { MediaAsset } from '@/domain/types';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { lightImpact } from '@/services/haptics';
import { toPhotoAsset } from '@/services/photoService';
import { colors, font, gutter, s } from '@/theme';
import type { PhotoAsset } from '@/types';
import { countLabel, formatCount } from '@/utils/format';

export default function ReviewScreen() {
  const session = useSession();
  const library = useLibrary();
  const { toast, showToast } = useToast(120);
  const [busy, setBusy] = useState(false);
  const [sheetAsset, setSheetAsset] = useState<MediaAsset | null>(null);
  const count = session.pendingCount;
  const { width } = useWindowDimensions();
  const cell = (width - gutter * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  const pendingAssets = useMemo(
    () =>
      session.pendingIds
        .map((id) => library.assetsById.get(id))
        .filter((asset): asset is MediaAsset => Boolean(asset)),
    [library.assetsById, session.pendingIds],
  );
  const sizes = useMemo(() => {
    let bytes = 0;
    let unsized = session.pendingIds.length - pendingAssets.length;
    for (const asset of pendingAssets) {
      if (asset.fileSize == null) {
        unsized += 1;
      } else {
        bytes += asset.fileSize + (asset.pairedVideoSize ?? 0);
      }
    }
    return { bytes, unsized };
  }, [pendingAssets, session.pendingIds.length]);

  const protectedPending = useMemo(
    () => session.pendingIds.filter((id) => library.protectedIds.has(id)),
    [library.protectedIds, session.pendingIds],
  );

  const dayCounts = useMemo(() => countByDay(library.assets), [library.assets]);
  const candidates = useMemo(
    () =>
      library.settings.memoryRescue
        ? findRescueCandidates(session.pendingIds, {
            assetsById: library.assetsById,
            protectedIds: library.manualProtectedIds,
            collectionNamesByAsset: library.collectionNamesByAsset,
            rescuedIds: library.rescuedIds,
            dayCounts,
            keepReasons: library.keepReasons,
            showdownKeeperIds: library.showdownKeeperIds,
          })
        : [],
    [
      dayCounts,
      library.assetsById,
      library.collectionNamesByAsset,
      library.keepReasons,
      library.manualProtectedIds,
      library.rescuedIds,
      library.settings.memoryRescue,
      library.showdownKeeperIds,
      session.pendingIds,
    ],
  );

  const noun = pendingAssets.every((asset) => asset.mediaType === 'video')
    ? 'video'
    : pendingAssets.some((asset) => asset.mediaType === 'video')
      ? 'item'
      : 'photo';

  const runDelete = async (overrideProtection: boolean) => {
    setBusy(true);
    const result = await session.confirmDelete({ overrideProtection });
    setBusy(false);

    if (result.status === 'success') {
      const held = result.heldBackIds.length;
      if (result.deletedIds.length === 0 && held > 0) {
        Alert.alert('Nothing was deleted', `${countLabel(held, 'protected item')} stayed in your batch.`);
        return;
      }
      Alert.alert(
        `${countLabel(result.deletedIds.length, noun)} deleted`,
        `${
          Platform.OS === 'ios'
            ? 'They are in Recently Deleted for about 30 days if you change your mind.'
            : 'Those items were removed from your library.'
        }${held > 0 ? ` ${countLabel(held, 'protected item')} stayed.` : ''}`,
        [{ text: 'Nice', onPress: () => (held > 0 ? undefined : router.back()) }],
      );
      return;
    }

    if (result.status === 'partial') {
      Alert.alert(
        'Some items were deleted',
        `${formatCount(result.deletedIds.length)} made it through. ${formatCount(result.remainingIds.length)} are still selected so you can retry.`,
      );
      return;
    }

    if (result.status === 'cancelled') {
      Alert.alert('Nothing was deleted', 'Your selections are still here if you want to try again.');
      return;
    }

    Alert.alert("We couldn't delete these", result.message);
  };

  const confirmNative = () => {
    const proceed = (overrideProtection: boolean) => {
      const total = overrideProtection ? count : count - protectedPending.length;
      Alert.alert(
        `Delete ${countLabel(total, noun)}?`,
        Platform.OS === 'ios'
          ? 'Your iPhone will ask you to confirm. Deleted items move to Recently Deleted for about 30 days.'
          : 'Your phone may ask you to confirm. Some Android versions delete permanently.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: `Delete ${formatCount(total)}`, style: 'destructive', onPress: () => void runDelete(overrideProtection) },
        ],
      );
    };

    if (protectedPending.length === 0) {
      proceed(false);
      return;
    }
    const why = protectedPending
      .slice(0, 3)
      .map((id) => (library.keepReasons.get(id) ?? []).map(keepReasonLabel)[0])
      .filter(Boolean);
    Alert.alert(
      `${countLabel(protectedPending.length, 'protected item')} in this batch`,
      `${why.length ? `${[...new Set(why)].join('. ')}. ` : ''}Protected photos stay unless you include them.`,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(protectedPending.length < count ? [{ text: 'Leave them out', onPress: () => proceed(false) }] : []),
        { text: 'Include them', style: 'destructive' as const, onPress: () => proceed(true) },
      ],
    );
  };

  const openPreview = useCallback(
    (asset: MediaAsset | PhotoAsset) => {
      session.setPreviewPhoto('subtypes' in asset ? toPhotoAsset(asset) : asset);
      router.push('/preview');
    },
    [session],
  );

  const keepOne = useCallback(
    (id: string) => {
      void lightImpact();
      session.removeFromPending(id);
    },
    [session],
  );

  if (count === 0) {
    return (
      <Screen>
        <ScreenHeader title={null} />
        <EmptyState
          icon={<Sparkles color={colors.blue} size={32} strokeWidth={2.4} />}
          title="Nothing to delete!"
          subtitle="Swipe left on anything you no longer want, or mark items from a cleanup."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const rescueOn = library.settings.memoryRescue;

  return (
    <Screen>
      <FlatList
        data={session.pendingPhotos}
        numColumns={COLUMNS}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        columnWrapperStyle={styles.gridRow}
        showsVerticalScrollIndicator={false}
        initialNumToRender={18}
        windowSize={7}
        extraData={library.protectedIds}
        ListHeaderComponent={
          <View>
            <View style={styles.header}>
              <ScreenHeader
                eyebrow="Final review"
                eyebrowTone="red"
                title="One last look."
                subtitle="Nothing leaves your library until you say so."
              />
            </View>
            <WorthAnotherLook
              candidates={candidates}
              assetsById={library.assetsById}
              onOpen={openPreview}
              onKeep={keepOne}
              onProtect={(id) => {
                void lightImpact();
                void library.protect([id]);
                session.removeFromPending(id);
                showToast({ text: 'Protected and kept' });
              }}
            />
            <View style={styles.head}>
              <Text style={styles.headTitle}>Selected for deletion</Text>
              <Text style={styles.headCount} numberOfLines={1}>
                {countLabel(count, noun)}
                {sizes.bytes > 0 ? ` · ≈ ${formatBytes(sizes.bytes)}${sizes.unsized > 0 ? '+' : ''}` : ''}
              </Text>
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const shielded = library.protectedIds.has(item.id);
          return (
            <Pressable
              onPress={() => session.removeFromPending(item.id)}
              onLongPress={() => {
                const asset = library.assetsById.get(item.id);
                if (asset) {
                  setSheetAsset(asset);
                } else {
                  openPreview(item);
                }
              }}
              delayLongPress={280}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: true }}
              accessibilityLabel={`${shielded ? 'Protected, will be held back. ' : ''}Selected for deletion. Tap to keep it instead`}
              accessibilityHint="Touch and hold for options"
              style={[styles.cell, { width: cell, height: cell * CELL_RATIO }]}
            >
              <LibraryImage photo={item} contentFit="cover" priority="low" />
              {shielded ? (
                <View style={styles.shield}>
                  <Icon name="shield" size={12} color={colors.keeperInk} />
                </View>
              ) : null}
              <View style={styles.check}>
                <Icon name="check" size={12} color={colors.white} strokeWidth={2.6} />
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View>
            <Pressable
              onPress={() => router.push('/keep-rules')}
              accessibilityRole="button"
              accessibilityLabel={`Worth another look is ${rescueOn ? 'on' : 'off'}. Open Smart Keep Rules`}
              style={styles.rescue}
            >
              <Icon name="shield" size={20} color={colors.limeNoticeInk} />
              <View style={styles.flex}>
                <Text style={styles.rescueTitle}>
                  {protectedPending.length > 0
                    ? `${countLabel(protectedPending.length, 'protected item')} will be held back`
                    : rescueOn
                      ? 'Smart Keep Rules are watching'
                      : 'Second looks are off'}
                </Text>
                <Text style={styles.rescueSub}>
                  {protectedPending.length > 0
                    ? `Unless you include ${protectedPending.length === 1 ? 'it' : 'them'} when confirming. Tap to see your rules.`
                    : rescueOn
                      ? 'Favorites, collections, documents and more get flagged above before anything goes.'
                      : 'Turn on “Worth another look” in Settings to flag photos that may matter.'}
                </Text>
              </View>
              <Icon name="chevronRight" size={15} color={colors.limeNoticeInk} />
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => {
                Alert.alert(`Keep all ${countLabel(count, noun)}?`, 'They will be removed from this deletion batch.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Keep all',
                    onPress: () => {
                      session.keepAllPending();
                      router.back();
                    },
                  },
                ]);
              }}
              accessibilityRole="button"
              hitSlop={10}
              style={styles.keepAll}
            >
              <Text style={styles.keepAllText}>Keep all instead</Text>
            </Pressable>
          </View>
        }
      />
      <View style={styles.footer}>
        <View style={styles.footerRow}>
          <Text style={styles.footerCount} numberOfLines={1}>
            {countLabel(count, 'item')} selected
          </Text>
          <Text style={styles.footerHint} numberOfLines={1}>
            Tap a photo to keep it · hold for options
          </Text>
        </View>
        <Pressable
          onPress={() => {
            void lightImpact();
            confirmNative();
          }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          style={({ pressed }) => [styles.delete, (pressed || busy) && styles.deletePressed]}
        >
          <Text style={styles.deleteText}>
            {busy ? 'Deleting…' : `Review & delete ${countLabel(count, noun)}`}
          </Text>
        </Pressable>
      </View>
      <PhotoActionSheet
        asset={sheetAsset}
        visible={sheetAsset !== null}
        onClose={() => setSheetAsset(null)}
        sourceTitle="Review"
        onChanged={(text) => showToast({ text })}
      />
      {toast}
    </Screen>
  );
}

const COLUMNS = 3;
const GAP = s(7);
// Thumbnails in the mockup are 99.3 x 104: slightly taller than square.
const CELL_RATIO = 104 / 99.33;

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: gutter,
    paddingBottom: s(24),
  },
  header: {
    marginHorizontal: -gutter,
  },
  flex: {
    flex: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(10),
    marginBottom: s(12),
  },
  headTitle: {
    ...font(14, 'bold', { lineHeight: 17 }),
  },
  headCount: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#767B83' }),
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  gridRow: {
    gap: GAP,
    marginBottom: GAP,
  },
  cell: {
    borderRadius: s(11),
    overflow: 'hidden',
    backgroundColor: colors.surfaceSunken,
  },
  shield: {
    position: 'absolute',
    top: s(5),
    left: s(5),
    padding: s(4),
    borderRadius: s(8),
    backgroundColor: colors.lime,
  },
  check: {
    position: 'absolute',
    top: s(5),
    right: s(5),
    width: s(21),
    height: s(21),
    borderRadius: s(11),
    backgroundColor: colors.blue,
    borderWidth: 1,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rescue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: colors.limeNotice,
    borderRadius: s(12),
    paddingVertical: s(12),
    paddingHorizontal: s(10),
    marginTop: s(17) - GAP,
  },
  rescueTitle: {
    ...font(11, 'bold', { lineHeight: 13.5, color: colors.limeNoticeInk }),
  },
  rescueSub: {
    ...font(9, 'regular', { lineHeight: 11.5, color: colors.limeNoticeInk }),
    marginTop: s(3),
  },
  keepAll: {
    alignSelf: 'center',
    marginTop: s(16),
  },
  keepAllText: {
    ...font(11, 'bold', { lineHeight: 14, color: colors.textSecondary }),
  },
  footer: {
    marginHorizontal: gutter,
    paddingTop: s(12),
    paddingBottom: s(10),
    borderTopWidth: 1,
    borderTopColor: '#EDEAE5',
    backgroundColor: colors.cream,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(8),
    marginBottom: s(11),
  },
  footerCount: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
    fontVariant: ['tabular-nums'],
  },
  footerHint: {
    ...font(9, 'regular', { lineHeight: 11, color: '#8F9298' }),
    flexShrink: 1,
  },
  delete: {
    backgroundColor: colors.coral,
    borderRadius: s(12),
    padding: s(14),
    alignItems: 'center',
  },
  deletePressed: {
    opacity: 0.8,
  },
  deleteText: {
    ...font(12, 'bold', { lineHeight: 14.5, color: colors.white }),
  },
});
