import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Check, Film } from 'lucide-react-native';

import { SelectionLayer } from '@/components/cleanup/SelectionLayer';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Notice } from '@/components/ui/Notice';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Thumb } from '@/components/ui/Thumb';
import { useToast } from '@/components/ui/Toast';
import { formatBytes } from '@/domain/storage';
import type { MediaAsset } from '@/domain/types';
import { isLargeVideo, useCleanupActions } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, radii, typography } from '@/theme';
import { countLabel, formatCaptureDate, formatDuration } from '@/utils/format';

type Kind = 'large' | 'recordings' | 'all' | 'live';
type Sort = 'largest' | 'longest' | 'newest' | 'oldest';

const TITLES: Record<Kind, string> = {
  large: 'Large videos',
  recordings: 'Screen recordings',
  all: 'All videos',
  live: 'Live Photo motion',
};

function resolution(asset: MediaAsset): string {
  const short = Math.min(asset.width, asset.height);
  if (short >= 2160) {
    return '4K';
  }
  if (short >= 1080) {
    return '1080p';
  }
  if (short >= 720) {
    return '720p';
  }
  return `${asset.width}×${asset.height}`;
}

export default function VideosScreen() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const initial: Kind = params.kind === 'recordings' ? 'recordings' : params.kind === 'all' ? 'all' : 'large';
  const library = useLibrary();
  const actions = useCleanupActions('Videos');
  const { toast, showToast } = useToast(150);
  const [kind, setKind] = useState<Kind>(initial);
  const [sort, setSort] = useState<Sort>('largest');

  const videos = useMemo(() => library.assets.filter((asset) => asset.mediaType === 'video'), [library.assets]);
  const sizeBased = videos.length > 0 && videos.every((asset) => asset.fileSize != null);
  const livePhotos = useMemo(
    () => library.assets.filter((asset) => asset.mediaType === 'photo' && (asset.pairedVideoSize ?? 0) > 0),
    [library.assets],
  );

  const items = useMemo(() => {
    let list: MediaAsset[];
    switch (kind) {
      case 'large':
        list = videos.filter((asset) => isLargeVideo(asset, sizeBased));
        break;
      case 'recordings':
        list = videos.filter((asset) => asset.isScreenRecording);
        break;
      case 'live':
        list = livePhotos;
        break;
      default:
        list = videos;
    }
    const size = (asset: MediaAsset) => (kind === 'live' ? asset.pairedVideoSize : asset.fileSize) ?? -1;
    return [...list].sort((a, b) => {
      switch (sort) {
        case 'largest':
          return size(b) - size(a) || b.duration - a.duration;
        case 'longest':
          return b.duration - a.duration;
        case 'newest':
          return b.creationTime - a.creationTime;
        default:
          return a.creationTime - b.creationTime;
      }
    });
  }, [kind, livePhotos, sizeBased, sort, videos]);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, library.protectedIds);
  const totalBytes = items.reduce((sum, item) => sum + ((kind === 'live' ? item.pairedVideoSize : item.fileSize) ?? 0), 0);
  const unsized = items.filter((item) => (kind === 'live' ? item.pairedVideoSize : item.fileSize) == null).length;

  const renderItem = useCallback(
    ({ item }: { item: MediaAsset }) => {
      const selected = selection.selected.has(item.id);
      const bytes = kind === 'live' ? item.pairedVideoSize : item.fileSize;
      return (
        <Pressable
          onPress={() => (selection.selecting ? selection.toggle(item.id) : actions.openPreview(item))}
          onLongPress={() => selection.start(item.id)}
          delayLongPress={280}
          accessibilityRole={selection.selecting ? 'checkbox' : 'button'}
          accessibilityState={selection.selecting ? { checked: selected } : undefined}
          accessibilityLabel={`${kind === 'live' ? 'Live Photo' : 'Video'} from ${formatCaptureDate(item.creationTime)}, ${
            bytes != null ? formatBytes(bytes) : 'size unavailable'
          }`}
          style={[styles.row, selected && styles.rowSelected]}
        >
          <Thumb asset={item} size={76} radius={14} isProtected={library.protectedIds.has(item.id)} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>
              {bytes != null ? formatBytes(bytes) : 'Size unavailable'}
              {kind === 'live' ? ' of motion' : ''}
            </Text>
            <Text style={styles.caption}>
              {kind === 'live' ? 'Live Photo' : formatDuration(item.duration)} · {resolution(item)}
            </Text>
            <Text style={styles.caption}>
              {formatCaptureDate(item.creationTime)}
              {actions.pendingSet.has(item.id) ? ' · Marked to delete' : ''}
            </Text>
          </View>
          {selection.selecting ? (
            <View style={[styles.check, selected && styles.checkOn]}>
              {selected ? <Check color={colors.white} size={14} strokeWidth={3} /> : null}
            </View>
          ) : null}
        </Pressable>
      );
    },
    [actions, kind, library.protectedIds, selection],
  );

  const header = (
    <View>
      <ScreenHeader
        title={TITLES[kind]}
        subtitle={`${countLabel(items.length, kind === 'live' ? 'Live Photo' : 'video')}${
          totalBytes > 0 ? ` · ≈ ${formatBytes(totalBytes)}${unsized > 0 ? '+' : ''}` : ''
        }`}
      />
      <SegmentedControl<Kind>
        value={kind}
        onChange={(value) => {
          selection.finish();
          setKind(value);
        }}
        scrollable
        options={[
          { value: 'large', label: 'Large' },
          { value: 'recordings', label: 'Screen recordings' },
          { value: 'all', label: 'All videos' },
          ...(livePhotos.length > 0 ? [{ value: 'live' as const, label: 'Live Photos' }] : []),
        ]}
      />
      <View style={styles.sortRow}>
        <SegmentedControl<Sort>
          value={sort}
          onChange={setSort}
          accessibilityLabel="Sort"
          options={[
            { value: 'largest', label: 'Largest' },
            { value: 'longest', label: 'Longest' },
            { value: 'newest', label: 'Newest' },
            { value: 'oldest', label: 'Oldest' },
          ]}
        />
      </View>
      {!sizeBased && kind !== 'live' ? (
        <View style={styles.notice}>
          <Notice
            tone="warning"
            message={
              library.nativeAnalysis
                ? 'Some sizes are still being measured or are stored in iCloud. "Large" uses length until every size is known.'
                : 'File sizes need the Flick iOS build. "Large" means longer than a minute here.'
            }
          />
        </View>
      ) : null}
      {kind === 'live' ? (
        <View style={styles.notice}>
          <Notice message="This is the short video inside each Live Photo. Deleting removes the whole Live Photo, still included." />
        </View>
      ) : null}
      <Text style={styles.hint}>Tap to play. Long-press to select several.</Text>
    </View>
  );

  return (
    <Screen edges={['top']}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        extraData={selection.selected}
        initialNumToRender={12}
        windowSize={9}
        ListEmptyComponent={
          <View style={styles.empty}>
            <EmptyState
              icon={<Film color={colors.blue} size={32} strokeWidth={2.4} />}
              title={kind === 'recordings' ? 'No screen recordings.' : 'No videos here.'}
              subtitle="Nothing to clear in this view right now."
            />
          </View>
        }
      />
      <SelectionLayer selection={selection} sourceTitle={TITLES[kind]} showToast={showToast} />
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 180,
  },
  sortRow: {
    marginTop: 12,
  },
  notice: {
    marginTop: 12,
  },
  hint: {
    ...typography.caption,
    paddingHorizontal: 20,
    marginTop: 12,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: 20,
    marginVertical: 5,
    padding: 10,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  rowSelected: {
    backgroundColor: colors.blueTint,
  },
  flex: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...typography.cardTitle,
    fontVariant: ['tabular-nums'],
  },
  caption: {
    ...typography.caption,
    fontVariant: ['tabular-nums'],
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  empty: {
    paddingTop: 40,
    minHeight: 320,
  },
});
