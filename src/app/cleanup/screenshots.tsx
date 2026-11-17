import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Layers, Search, Smartphone, X } from 'lucide-react-native';

import { SelectionLayer } from '@/components/cleanup/SelectionLayer';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Notice } from '@/components/ui/Notice';
import { PhotoActionSheet } from '@/components/ui/PhotoActionSheet';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SelectableGrid } from '@/components/ui/SelectableGrid';
import { useToast } from '@/components/ui/Toast';
import { pixelCount } from '@/domain/quality';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions, useSessionLauncher } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary, useScan } from '@/features/library/LibraryProvider';
import { useSession } from '@/hooks/useSession';
import { colors, radii, typography } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';

type Filter = 'recent' | 'oldest' | 'largest' | 'reviewed';

export default function ScreenshotsScreen() {
  const library = useLibrary();
  const { scan, indexText } = useScan();
  const session = useSession();
  const actions = useCleanupActions('Screenshots');
  const { launchAssets } = useSessionLauncher();
  const { toast, showToast } = useToast(150);
  const [filter, setFilter] = useState<Filter>('recent');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Set<string> | null>(null);
  const [sheetAsset, setSheetAsset] = useState<MediaAsset | null>(null);

  const all = useMemo(() => library.assets.filter((asset) => asset.isScreenshot), [library.assets]);
  const sizesKnown = all.length > 0 && all.every((asset) => asset.fileSize != null);
  const { searchText } = library;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMatches(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchText(trimmed).then((rows) => {
        if (!cancelled) {
          setMatches(new Set(rows.map((row) => row.id)));
        }
      });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searchText]);

  const items = useMemo(() => {
    const reviewed = (asset: MediaAsset) => Boolean(session.decisions[asset.id]);
    let list = all.filter((asset) => (filter === 'reviewed' ? reviewed(asset) : !reviewed(asset)));
    if (matches) {
      list = list.filter((asset) => matches.has(asset.id));
    }
    switch (filter) {
      case 'oldest':
        return [...list].sort((a, b) => a.creationTime - b.creationTime);
      case 'largest':
        return [...list].sort((a, b) =>
          sizesKnown ? (b.fileSize ?? 0) - (a.fileSize ?? 0) : pixelCount(b) - pixelCount(a),
        );
      default:
        return [...list].sort((a, b) => b.creationTime - a.creationTime);
    }
  }, [all, filter, matches, session.decisions, sizesKnown]);

  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, library.protectedIds);
  const textProgress = scan.textProgress;
  const canSearch = library.nativeAnalysis;
  const unindexed = Math.max(0, all.length - library.ocrIndexed);

  const header = (
    <View>
      <ScreenHeader
        title="Screenshots"
        subtitle={`${countLabel(all.length, 'screenshot')}`}
        right={
          items.length > 0 && filter !== 'reviewed' ? (
            <Pressable
              onPress={() =>
                launchAssets({ id: `screenshots:${filter}`, title: 'Screenshots', kind: 'screenshots', assets: items })
              }
              accessibilityRole="button"
              accessibilityLabel="Swipe through these screenshots"
              style={styles.swipeBtn}
            >
              <Layers color={colors.blue} size={16} strokeWidth={2.4} />
              <Text style={styles.swipeText}>Swipe</Text>
            </Pressable>
          ) : null
        }
      />
      {canSearch ? (
        <View style={styles.searchWrap}>
          <View style={styles.search}>
            <Search color={colors.textTertiary} size={18} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={library.ocrIndexed > 0 ? 'Filter by text in screenshots' : 'Index text to search'}
              placeholderTextColor={colors.textTertiary}
              style={styles.searchInput}
              editable={library.ocrIndexed > 0}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search screenshot text"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={8}>
                <X color={colors.textTertiary} size={18} />
              </Pressable>
            ) : null}
          </View>
          {scan.textRunning && textProgress ? (
            <View style={styles.indexing}>
              <Text style={styles.caption}>
                Reading text on your phone · {formatCount(textProgress.done)} of {formatCount(textProgress.total)}
              </Text>
              <ProgressBar value={textProgress.total ? textProgress.done / textProgress.total : 0} height={5} />
            </View>
          ) : unindexed > 0 ? (
            <Pressable onPress={indexText} accessibilityRole="button" style={styles.indexBtn}>
              <Text style={styles.indexText}>
                {library.ocrIndexed === 0
                  ? `Make ${countLabel(all.length, 'screenshot')} searchable`
                  : `Index ${formatCount(unindexed)} more for search`}
              </Text>
              <Text style={styles.caption}>Text is read on-device with Apple Vision. Nothing leaves your phone.</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.push('/search')} accessibilityRole="button" hitSlop={6}>
              <Text style={styles.link}>Open Screenshot Search for snippets and categories →</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      <SegmentedControl<Filter>
        value={filter}
        onChange={(value) => {
          selection.finish();
          setFilter(value);
        }}
        scrollable
        options={[
          { value: 'recent', label: 'Recent' },
          { value: 'oldest', label: 'Oldest' },
          { value: 'largest', label: 'Largest' },
          { value: 'reviewed', label: 'Already reviewed' },
        ]}
      />
      {filter === 'largest' && !sizesKnown ? (
        <View style={styles.notice}>
          <Notice
            tone="warning"
            message={
              library.nativeAnalysis
                ? 'Some file sizes are still being measured, so this is sorted by resolution for now.'
                : 'File sizes need the Flick iOS build, so this is sorted by resolution.'
            }
          />
        </View>
      ) : null}
      <Text style={styles.hint}>
        {selection.selecting ? 'Tap to select. Protected items stay out of Select all.' : 'Touch and hold for options, or select several.'}
      </Text>
    </View>
  );

  return (
    <Screen edges={['top']}>
      <SelectableGrid
        items={items}
        selected={selection.selected}
        selecting={selection.selecting}
        protectedIds={library.protectedIds}
        onToggle={selection.toggle}
        onStartSelecting={selection.start}
        onOpen={actions.openPreview}
        onLongPress={setSheetAsset}
        labelFor={(item) => (actions.pendingSet.has(item.id) ? 'Marked' : undefined)}
        header={header}
        empty={
          <View style={styles.empty}>
            <EmptyState
              icon={<Smartphone color={colors.blue} size={32} strokeWidth={2.4} />}
              title={matches ? 'No screenshots match.' : filter === 'reviewed' ? 'Nothing reviewed yet.' : 'All screenshots reviewed.'}
              subtitle={
                matches
                  ? 'Only indexed screenshots are searchable.'
                  : filter === 'reviewed'
                    ? 'Screenshots you keep or mark show up here.'
                    : 'Nice. Check "Already reviewed" to revisit them.'
              }
            />
          </View>
        }
      />
      <SelectionLayer selection={selection} sourceTitle="Screenshots" showToast={showToast} />
      <PhotoActionSheet
        asset={sheetAsset}
        visible={sheetAsset !== null}
        onClose={() => setSheetAsset(null)}
        sourceTitle="Screenshots"
        onChanged={(text) => showToast({ text })}
        extra={
          sheetAsset
            ? [{ label: 'Select several', icon: <Layers color={colors.blue} size={18} strokeWidth={2.3} />, onPress: () => selection.start(sheetAsset.id) }]
            : []
        }
      />
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    paddingHorizontal: 20,
    marginBottom: 14,
    gap: 10,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  searchInput: {
    ...typography.bodyStrong,
    flex: 1,
    paddingVertical: 10,
  },
  indexing: {
    gap: 6,
  },
  indexBtn: {
    padding: 14,
    borderRadius: radii.md,
    backgroundColor: colors.blueTint,
    gap: 2,
  },
  indexText: {
    ...typography.captionStrong,
    color: colors.blueDeep,
  },
  caption: {
    ...typography.caption,
    fontSize: 12,
  },
  link: {
    ...typography.captionStrong,
    color: colors.blue,
  },
  notice: {
    marginTop: 12,
  },
  hint: {
    ...typography.caption,
    paddingHorizontal: 20,
    marginTop: 12,
    marginBottom: 12,
  },
  empty: {
    paddingTop: 40,
    minHeight: 320,
  },
  swipeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.blueTint,
  },
  swipeText: {
    ...typography.captionStrong,
    color: colors.blue,
  },
});
