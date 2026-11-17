import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';

import { BarChart } from '@/components/charts/BarChart';
import { DonutChart } from '@/components/charts/DonutChart';
import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { formatBytes, summarizeStorage, type SizeTotal, type StorageCategory } from '@/domain/storage';
import { buildTimeline } from '@/domain/timeline';
import { isLargeVideo, useCleanupStats } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useDeviceStorage } from '@/hooks/useDeviceStorage';
import { useSession } from '@/hooks/useSession';
import { selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';
import { routes } from '@/utils/routes';

// Order and colours follow the mockup's donut: photos, screenshots, videos.
const CATEGORY_META: Record<StorageCategory, { label: string; color: string; href: Href | null; hint: string }> = {
  photos: { label: 'Photos', color: colors.blue, href: '/swipe', hint: 'Start swiping' },
  screenshots: { label: 'Screenshots', color: colors.yellow, href: '/cleanup/screenshots', hint: 'Open screenshots' },
  videos: { label: 'Videos', color: colors.coral, href: { pathname: '/cleanup/videos', params: { kind: 'all' } }, hint: 'Open videos' },
  screenRecordings: {
    label: 'Recordings',
    color: colors.charcoal,
    href: { pathname: '/cleanup/videos', params: { kind: 'recordings' } },
    hint: 'Open screen recordings',
  },
  livePhotoMotion: {
    label: 'Live motion',
    color: colors.lime,
    href: { pathname: '/cleanup/videos', params: { kind: 'live' } },
    hint: 'Open Live Photos',
  },
};
const ALWAYS_SHOWN: StorageCategory[] = ['photos', 'screenshots', 'videos'];
const COLLAPSED_YEARS = 4;

type Mode = 'size' | 'count';

/** Exact / partial / unavailable, never a guess. */
function measurement(total: SizeTotal, native: boolean): string {
  if (!native) {
    return 'Sizes unavailable';
  }
  if (total.count === 0) {
    return '';
  }
  if (total.unsized === 0) {
    return 'Measured exactly';
  }
  if (total.unsized === total.count) {
    return 'Not measured yet';
  }
  return `Partial · ${formatCount(total.unsized)} unmeasured`;
}

function Legend({
  color,
  label,
  value,
  caption,
  onPress,
  accessibilityHint,
}: {
  color: string;
  label: string;
  value: string;
  caption?: string;
  onPress?: () => void;
  accessibilityHint?: string;
}) {
  const body = (
    <View style={styles.legendRow}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <View style={styles.flex}>
        <Text style={styles.legendLabel} numberOfLines={1}>
          {label}
        </Text>
        {caption ? (
          <Text style={styles.legendCaption} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
      </View>
      <Text style={styles.legendValue} numberOfLines={1}>
        {value}
      </Text>
      {onPress ? <Icon name="chevronRight" size={13} color={colors.chevron} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable
      onPress={() => {
        void selectionHaptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {body}
    </Pressable>
  ) : (
    body
  );
}

export default function InsightsScreen() {
  const library = useLibrary();
  const session = useSession();
  const stats = useCleanupStats();
  const device = useDeviceStorage();
  const summary = useMemo(
    () => summarizeStorage(library.assets, session.pendingIds, library.history),
    [library.assets, library.history, session.pendingIds],
  );
  const hasSizes = summary.total.bytes > 0;
  const [mode, setMode] = useState<Mode>(hasSizes ? 'size' : 'count');
  const [allYears, setAllYears] = useState(false);
  const effectiveMode: Mode = hasSizes ? mode : 'count';

  const categories = (Object.keys(CATEGORY_META) as StorageCategory[]).filter(
    (key) => ALWAYS_SHOWN.includes(key) || summary.categories[key].count > 0,
  );
  const segments = categories.map((key) => ({
    key,
    color: CATEGORY_META[key].color,
    value: effectiveMode === 'size' ? summary.categories[key].bytes : summary.categories[key].count,
  }));

  const largeMedia = useMemo(() => {
    const total = { count: 0, bytes: 0, unsized: 0 };
    for (const asset of library.assets) {
      const big =
        isLargeVideo(asset, stats.largeVideos.sizeBased) ||
        (asset.mediaType === 'photo' && (asset.fileSize ?? 0) >= 15_000_000);
      if (big) {
        total.count += 1;
        if (asset.fileSize == null) {
          total.unsized += 1;
        } else {
          total.bytes += asset.fileSize + (asset.pairedVideoSize ?? 0);
        }
      }
    }
    return total;
  }, [library.assets, stats.largeVideos.sizeBased]);

  const years = useMemo(() => buildTimeline(library.assets), [library.assets]);
  const yearBars = useMemo(() => {
    const shown = allYears ? years : years.slice(0, COLLAPSED_YEARS);
    if (effectiveMode === 'size') {
      const bytes = new Map<number, number>();
      for (const asset of library.assets) {
        if (asset.creationTime > 0 && asset.fileSize != null) {
          const year = new Date(asset.creationTime).getFullYear();
          bytes.set(year, (bytes.get(year) ?? 0) + asset.fileSize + (asset.pairedVideoSize ?? 0));
        }
      }
      return shown.map((year) => ({
        key: String(year.year),
        label: String(year.year),
        value: bytes.get(year.year) ?? 0,
        display: formatBytes(bytes.get(year.year) ?? 0),
      }));
    }
    return shown.map((year) => ({
      key: String(year.year),
      label: String(year.year),
      value: year.count,
      display: formatCount(year.count),
    }));
  }, [allYears, effectiveMode, library.assets, years]);

  const explain = () => {
    const lines = ['Everything here is measured from your library on this phone. Nothing is estimated from averages.'];
    if (!hasSizes) {
      lines.push(
        library.nativeAnalysis
          ? 'File sizes are still being measured, so item counts are shown for now.'
          : 'File sizes need the Flick iOS build, so item counts are shown.',
      );
    } else if (summary.total.unsized > 0) {
      lines.push(
        `${countLabel(summary.total.unsized, 'item')} not measured yet (often iCloud-only originals). Sizes marked + are lower bounds.`,
      );
    }
    lines.push('"Marked to delete" is the measured size of your current selection. Nothing is freed until you confirm.');
    lines.push(
      'On iPhone, deleted items sit in Recently Deleted for about 30 days and still take up space until that album is emptied. "Removed" counts what left your library, not what the phone has reclaimed.',
    );
    if (device) {
      lines.push('Phone storage covers everything on your phone, including apps and system data.');
    }
    Alert.alert("What's in your library", lines.join('\n\n'));
  };

  const size = (total: SizeTotal) =>
    effectiveMode === 'size' ? `${formatBytes(total.bytes)}${total.unsized ? '+' : ''}` : formatCount(total.count);

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        <ScreenHeader eyebrow="The big picture" title="Storage insights" subtitle="A clearer look at your library." />

        <View style={styles.body}>
          <View style={styles.pair}>
            <View style={styles.metric}>
              <Text style={styles.metricEyebrow}>YOUR MEDIA</Text>
              <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatCount(summary.total.count)}
              </Text>
              <Text style={styles.metricCaption} numberOfLines={1}>
                {hasSizes
                  ? `${formatCount(summary.photoCount)} photos · ${formatCount(summary.videoCount)} videos`
                  : 'total items'}
              </Text>
              <Text style={styles.metricState} numberOfLines={1}>
                {hasSizes
                  ? `${formatBytes(summary.total.bytes)}${summary.total.unsized ? '+' : ''} · ${measurement(summary.total, library.nativeAnalysis)}`
                  : measurement(summary.total, library.nativeAnalysis)}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricEyebrow}>PHONE STORAGE</Text>
              <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
                {device ? formatBytes(device.available) : '—'}
              </Text>
              <Text style={styles.metricCaption} numberOfLines={1}>
                {device ? `free of ${formatBytes(device.total)}` : 'not available'}
              </Text>
              <Text style={styles.metricState} numberOfLines={1}>
                {device ? 'Reported by iOS' : ''}
              </Text>
            </View>
          </View>

          <View style={styles.titleRow}>
            <Text style={styles.h3} accessibilityRole="header">
              What&apos;s in your library
            </Text>
            <Pressable onPress={explain} accessibilityRole="button" accessibilityLabel="How this is measured" hitSlop={12}>
              <Icon name="info" size={17} color="#AAAAAA" />
            </Pressable>
          </View>
        </View>

        <View style={styles.segmented}>
          <SegmentedControl<Mode>
            value={effectiveMode}
            onChange={(next) => {
              if (next === 'size' && !hasSizes) {
                explain();
                return;
              }
              setMode(next);
            }}
            options={[
              { value: 'size', label: 'By size' },
              { value: 'count', label: 'By count' },
            ]}
          />
        </View>

        <View style={styles.body}>
          <View style={styles.chart}>
            <DonutChart
              segments={segments}
              centerTitle={effectiveMode === 'size' ? formatBytes(summary.total.bytes) : formatCount(summary.total.count)}
              centerCaption={effectiveMode === 'size' ? (summary.total.unsized ? 'measured' : 'of media') : 'items'}
              accessibilityLabel="Breakdown of your media by category"
            />
            <View style={styles.legend}>
              {categories.map((key) => {
                const meta = CATEGORY_META[key];
                const total = summary.categories[key];
                return (
                  <Legend
                    key={key}
                    color={meta.color}
                    label={meta.label}
                    value={size(total)}
                    onPress={meta.href && total.count > 0 ? () => router.push(meta.href!) : undefined}
                    accessibilityHint={meta.hint}
                  />
                );
              })}
            </View>
          </View>
          <Text style={styles.chartNote}>Tap a category to open its cleanup.</Text>
        </View>

        <SectionHeader title="Where the space goes" tight />
        <View style={styles.body}>
          <View style={styles.bars}>
            <Legend
              color={colors.yellow}
              label="Large media"
              caption={
                largeMedia.count
                  ? `Videos over 50 MB and photos over 15 MB · ${measurement(largeMedia, library.nativeAnalysis)}`
                  : library.nativeAnalysis
                    ? 'Nothing large found'
                    : 'Needs file sizes'
              }
              value={largeMedia.count ? (hasSizes ? `${formatBytes(largeMedia.bytes)}${largeMedia.unsized ? '+' : ''}` : formatCount(largeMedia.count)) : '—'}
              onPress={largeMedia.count ? () => router.push({ pathname: '/cleanup/videos', params: { kind: 'large' } }) : undefined}
              accessibilityHint="Open large videos"
            />
            <Legend
              color={colors.blue}
              label="Duplicates & similar"
              caption={
                library.nativeAnalysis
                  ? `${countLabel(stats.duplicates.groups, 'duplicate group')} · ${countLabel(stats.similar.groups, 'similar set')}`
                  : 'Needs the Flick iOS build'
              }
              value={formatCount(stats.duplicates.items + stats.similar.items)}
              onPress={stats.duplicates.groups + stats.similar.groups > 0 ? () => router.push(stats.duplicates.groups > 0 ? '/cleanup/duplicates' : '/cleanup/showdown') : undefined}
              accessibilityHint="Open duplicates"
            />
          </View>
        </View>

        <SectionHeader
          title={effectiveMode === 'size' ? 'Space over time' : 'Photos over time'}
          actionLabel={years.length > COLLAPSED_YEARS ? (allYears ? 'Recent years' : 'All years') : undefined}
          onAction={() => setAllYears((value) => !value)}
        />
        <View style={styles.body}>
          <Pressable
            onPress={() => router.push(routes.timeline)}
            accessibilityRole="button"
            accessibilityLabel="Open the memory timeline"
            style={({ pressed }) => [styles.bars, pressed && styles.pressed]}
          >
            <BarChart bars={yearBars} valueWidth={effectiveMode === 'size' ? 50 : 34} />
            <Text style={styles.chartNote}>Tap to browse by month in the timeline.</Text>
          </Pressable>
        </View>

        <SectionHeader title="Your cleanups" actionLabel="History" onAction={() => router.push('/history')} />
        <View style={styles.body}>
          <View style={styles.bars}>
            <Legend
              color={colors.coral}
              label="Marked to delete"
              caption={summary.pending.count ? `Estimated from your selection · ${measurement(summary.pending, library.nativeAnalysis)}` : 'Nothing selected yet'}
              value={`${countLabel(summary.pending.count, 'item')}${summary.pending.bytes > 0 ? ` · ${formatBytes(summary.pending.bytes)}${summary.pending.unsized ? '+' : ''}` : ''}`}
              onPress={summary.pending.count ? () => router.push('/review') : undefined}
              accessibilityHint="Open the deletion review"
            />
            <Legend
              color={colors.lime}
              label="Removed from your library"
              caption={summary.removed.count ? `${countLabel(summary.removed.batches, 'confirmed cleanup')} · may still sit in Recently Deleted` : 'No cleanups confirmed yet'}
              value={`${countLabel(summary.removed.count, 'item')}${
                summary.removed.bytes > 0 ? ` · ${formatBytes(summary.removed.bytes)}${summary.removed.unsized ? '+' : ''}` : ''
              }`}
              onPress={summary.removed.count ? () => router.push('/history') : undefined}
              accessibilityHint="Open cleanup history"
            />
          </View>
          <View style={styles.help}>
            <Icon name="info" size={19} color="#92959D" />
            <Text style={styles.helpText}>
              Removing an item from your library is not the same as getting the space back. On iPhone, deleted items sit in
              Recently Deleted for about 30 days and still take up space until that album is emptied. Flick can&apos;t see
              or empty Recently Deleted.
            </Text>
          </View>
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
  pair: {
    flexDirection: 'row',
    gap: s(10),
    marginTop: -s(4),
    marginBottom: s(25),
  },
  metric: {
    flex: 1,
    padding: s(14),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: s(14),
  },
  metricEyebrow: {
    ...font(9, 'bold', { letterSpacing: 1, lineHeight: 11, color: '#989BA0' }),
  },
  metricValue: {
    ...font(25, 'bold', { letterSpacing: -0.8, lineHeight: 30 }),
    marginTop: s(9),
    marginBottom: s(1),
    fontVariant: ['tabular-nums'],
  },
  metricCaption: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8D8F94' }),
  },
  metricState: {
    ...font(9, 'semibold', { lineHeight: 12, color: colors.textMuted }),
    marginTop: s(4),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: s(12),
  },
  h3: {
    ...font(18, 'bold', { letterSpacing: -0.55, lineHeight: 22 }),
  },
  segmented: {
    marginBottom: s(15),
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(17),
    backgroundColor: colors.surface,
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: '#F1EEE8',
    paddingVertical: s(19),
    paddingHorizontal: s(15),
  },
  chartNote: {
    ...font(9, 'regular', { lineHeight: 12, color: colors.textMuted }),
    marginTop: s(8),
    marginBottom: s(4),
    textAlign: 'center',
  },
  legend: {
    flex: 1,
    gap: s(13),
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(7),
  },
  swatch: {
    width: s(9),
    height: s(9),
    borderRadius: s(3),
  },
  legendLabel: {
    ...font(10, 'regular', { lineHeight: 12 }),
  },
  legendCaption: {
    ...font(8.5, 'regular', { lineHeight: 11, color: colors.textMuted }),
    marginTop: 2,
  },
  legendValue: {
    ...font(10, 'bold', { lineHeight: 12 }),
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  bars: {
    backgroundColor: colors.surface,
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: '#F0EEE8',
    paddingVertical: s(15),
    paddingHorizontal: s(12),
    gap: s(15),
  },
  help: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: s(9),
    marginVertical: s(18),
    marginHorizontal: s(3),
  },
  helpText: {
    ...font(11, 'regular', { lineHeight: 18, color: '#92959D' }),
    flex: 1,
  },
});
