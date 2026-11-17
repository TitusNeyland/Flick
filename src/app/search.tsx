import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';

import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { PhotoActionSheet } from '@/components/ui/PhotoActionSheet';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Thumb } from '@/components/ui/Thumb';
import { useToast } from '@/components/ui/Toast';
import {
  classifyScreenshotText,
  highlightSnippet,
  SCREENSHOT_CATEGORY_LABELS,
  searchTerms,
  type ScreenshotCategory,
} from '@/domain/screenshotSearch';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useLibrary, useScan } from '@/features/library/LibraryProvider';
import { colors, font, gutter, radii, s } from '@/theme';
import { countLabel, formatCaptureDate, formatCount } from '@/utils/format';

type Filter = 'all' | ScreenshotCategory;

interface Hit {
  asset: MediaAsset;
  text: string;
}

export default function SearchScreen() {
  const library = useLibrary();
  const { scan, indexText } = useScan();
  const actions = useCleanupActions('Screenshot search');
  const { toast, showToast } = useToast(24);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [categories, setCategories] = useState<Map<string, ScreenshotCategory>>(new Map());
  const [sheetAsset, setSheetAsset] = useState<MediaAsset | null>(null);

  const screenshots = useMemo(() => library.assets.filter((asset) => asset.isScreenshot), [library.assets]);
  const unindexed = Math.max(0, screenshots.length - library.ocrIndexed);
  const terms = useMemo(() => searchTerms(query), [query]);
  const { searchText, allScreenshotText, assetsById, ocrIndexed } = library;

  // Categories come from the stored text and refresh whenever more screenshots get indexed.
  useEffect(() => {
    let cancelled = false;
    void allScreenshotText().then((rows) => {
      if (cancelled) {
        return;
      }
      const next = new Map<string, ScreenshotCategory>();
      for (const row of rows) {
        const category = classifyScreenshotText(row.text);
        if (category) {
          next.set(row.id, category);
        }
      }
      setCategories(next);
    });
    return () => {
      cancelled = true;
    };
  }, [allScreenshotText, ocrIndexed]);

  useEffect(() => {
    if (terms.length === 0) {
      setHits(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchText(terms.join(' ')).then((rows) => {
        if (cancelled) {
          return;
        }
        setHits(
          rows
            .map((row) => ({ asset: assetsById.get(row.id), text: row.text }))
            .filter((hit): hit is Hit => Boolean(hit.asset)),
        );
      });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [assetsById, searchText, terms]);

  const availableCategories = useMemo(() => {
    const present = new Set(categories.values());
    return (Object.keys(SCREENSHOT_CATEGORY_LABELS) as ScreenshotCategory[]).filter((key) => present.has(key));
  }, [categories]);

  const rows = useMemo<Hit[]>(() => {
    const base: Hit[] =
      hits ??
      (filter === 'all'
        ? []
        : [...categories.entries()]
            .filter(([, category]) => category === filter)
            .map(([id]) => ({ asset: assetsById.get(id), text: '' }))
            .filter((hit): hit is Hit => Boolean(hit.asset)));
    const filtered = filter === 'all' ? base : base.filter((hit) => categories.get(hit.asset.id) === filter);
    return filtered.sort((a, b) => b.asset.creationTime - a.asset.creationTime);
  }, [assetsById, categories, filter, hits]);

  const openSheet = useCallback((asset: MediaAsset) => setSheetAsset(asset), []);

  const renderItem = useCallback(
    ({ item }: { item: Hit }) => {
      const snippet = terms.length > 0 ? highlightSnippet(item.text, terms) : null;
      const category = categories.get(item.asset.id);
      return (
        <Pressable
          onPress={() => actions.openPreview(item.asset)}
          onLongPress={() => openSheet(item.asset)}
          delayLongPress={280}
          accessibilityRole="button"
          accessibilityLabel={`Screenshot from ${formatCaptureDate(item.asset.creationTime)}`}
          accessibilityHint="Opens the screenshot. Touch and hold for options"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Thumb asset={item.asset} size={s(62)} radius={s(12)} isProtected={library.protectedIds.has(item.asset.id)} />
          <View style={styles.flex}>
            <View style={styles.rowHead}>
              <Text style={styles.rowDate}>{formatCaptureDate(item.asset.creationTime)}</Text>
              {category ? (
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{SCREENSHOT_CATEGORY_LABELS[category]}</Text>
                </View>
              ) : null}
              {actions.pendingSet.has(item.asset.id) ? (
                <View style={[styles.chip, styles.chipMarked]}>
                  <Text style={[styles.chipText, styles.chipMarkedText]}>Marked</Text>
                </View>
              ) : null}
            </View>
            {snippet ? (
              <Text style={styles.snippet} numberOfLines={2}>
                {snippet.before}
                <Text style={styles.match}>{snippet.match}</Text>
                {snippet.after}
              </Text>
            ) : (
              <Text style={styles.snippet} numberOfLines={2}>
                {item.text ? item.text.replace(/\s+/g, ' ').slice(0, 120) : 'Touch and hold for options'}
              </Text>
            )}
          </View>
          <Pressable
            onPress={() => openSheet(item.asset)}
            accessibilityRole="button"
            accessibilityLabel="More options"
            hitSlop={10}
            style={styles.more}
          >
            <Text style={styles.moreText}>⋯</Text>
          </Pressable>
        </Pressable>
      );
    },
    [actions, categories, library.protectedIds, openSheet, terms],
  );

  const canSearch = library.nativeAnalysis;
  const textProgress = scan.textProgress;

  const header = (
    <View>
      <ScreenHeader
        eyebrow="Screenshot search"
        title="Find what you saved."
        subtitle="Search the words inside your screenshots. Everything is read on your phone."
      />
      {canSearch ? (
        <View style={styles.body}>
          <View style={styles.search}>
            <Search color={colors.textTertiary} size={18} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={library.ocrIndexed > 0 ? 'reservation, receipt, address…' : 'Index your screenshots to search'}
              placeholderTextColor={colors.textTertiary}
              style={styles.input}
              editable={library.ocrIndexed > 0}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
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
                Reading text · {formatCount(textProgress.done)} of {formatCount(textProgress.total)}
              </Text>
              <ProgressBar value={textProgress.total ? textProgress.done / textProgress.total : 0} height={5} />
            </View>
          ) : unindexed > 0 ? (
            <Pressable onPress={indexText} accessibilityRole="button" style={styles.indexBtn}>
              <Text style={styles.indexText}>
                {library.ocrIndexed === 0
                  ? `Make ${countLabel(screenshots.length, 'screenshot')} searchable`
                  : `Index ${formatCount(unindexed)} more`}
              </Text>
              <Text style={styles.caption}>Uses Apple Vision on-device. Nothing is uploaded.</Text>
            </Pressable>
          ) : (
            <Text style={styles.caption}>
              {countLabel(library.ocrIndexed, 'screenshot')} searchable · {formatCount(categories.size)} sorted into
              categories
            </Text>
          )}
          {availableCategories.length > 0 ? (
            <View style={styles.filters}>
              <SegmentedControl<Filter>
                value={filter}
                onChange={setFilter}
                scrollable
                flush
                options={[
                  { value: 'all', label: 'All' },
                  ...availableCategories.map((key) => ({ value: key, label: SCREENSHOT_CATEGORY_LABELS[key] })),
                ]}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['top']}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.asset.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
        ListEmptyComponent={
          <View style={styles.empty}>
            {!canSearch ? (
              <EmptyState
                icon={<Search color={colors.blue} size={32} strokeWidth={2.4} />}
                title="Screenshot search needs the Flick build."
                subtitle="Text recognition runs on your phone with Apple Vision, which is only available in the Flick iPhone build."
              />
            ) : terms.length > 0 && hits ? (
              <EmptyState
                icon={<Search color={colors.blue} size={32} strokeWidth={2.4} />}
                title="No screenshots match."
                subtitle={unindexed > 0 ? `${formatCount(unindexed)} screenshots are not indexed yet.` : 'Try another word.'}
              />
            ) : filter !== 'all' ? (
              <EmptyState
                icon={<Search color={colors.blue} size={32} strokeWidth={2.4} />}
                title={`No ${SCREENSHOT_CATEGORY_LABELS[filter].toLowerCase()} found.`}
                subtitle="Categories only appear when the text clearly matches."
              />
            ) : (
              <EmptyState
                icon={<Search color={colors.blue} size={32} strokeWidth={2.4} />}
                title="Search by what's written in a screenshot."
                subtitle="Try a confirmation number, a street, a product name or a date printed inside the image."
              />
            )}
          </View>
        }
      />
      <PhotoActionSheet
        asset={sheetAsset}
        visible={sheetAsset !== null}
        onClose={() => setSheetAsset(null)}
        sourceTitle="Screenshot search"
        onChanged={(text) => showToast({ text })}
      />
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: s(60),
  },
  body: {
    paddingHorizontal: gutter,
    gap: s(10),
    marginBottom: s(12),
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    paddingHorizontal: s(14),
    minHeight: s(48),
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    ...font(13, 'semibold', { lineHeight: 18 }),
    flex: 1,
    paddingVertical: s(10),
  },
  indexing: {
    gap: s(6),
  },
  indexBtn: {
    padding: s(14),
    borderRadius: radii.md,
    backgroundColor: colors.blueTint,
    gap: 2,
  },
  indexText: {
    ...font(11, 'bold', { lineHeight: 15, color: colors.blueDeep }),
  },
  caption: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
  },
  filters: {
    marginHorizontal: -gutter,
    paddingHorizontal: gutter,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginHorizontal: gutter,
    marginBottom: s(8),
    padding: s(10),
    borderRadius: s(14),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    flexWrap: 'wrap',
  },
  rowDate: {
    ...font(11, 'bold', { lineHeight: 14 }),
  },
  chip: {
    paddingHorizontal: s(7),
    paddingVertical: s(2),
    borderRadius: s(6),
    backgroundColor: colors.yellowTint,
  },
  chipText: {
    ...font(9, 'bold', { lineHeight: 12, color: colors.yellowInk }),
  },
  chipMarked: {
    backgroundColor: colors.coralTint,
  },
  chipMarkedText: {
    color: colors.coralInk,
  },
  snippet: {
    ...font(11, 'regular', { lineHeight: 15, color: colors.textSecondary }),
    marginTop: s(4),
  },
  match: {
    ...font(11, 'bold', { lineHeight: 15, color: colors.blueDeep }),
    backgroundColor: colors.yellowTint,
  },
  more: {
    paddingHorizontal: s(4),
  },
  moreText: {
    ...font(18, 'bold', { lineHeight: 22, color: colors.chevron }),
  },
  empty: {
    paddingTop: s(30),
    minHeight: s(320),
  },
});
