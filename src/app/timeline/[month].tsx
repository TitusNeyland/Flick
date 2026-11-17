import { memo, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { CalendarDays } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Thumb } from '@/components/ui/Thumb';
import { inferEvents, monthKey, parseMonthKey, type TimelineEvent } from '@/domain/timeline';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions, useSessionLauncher } from '@/features/cleanup/hooks';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, radii, typography } from '@/theme';
import { countLabel, formatCaptureDate, formatMonthYear, formatTime } from '@/utils/format';

const MAX_EVENT_THUMBS = 12;
const GAP = 6;

function eventTitle(event: TimelineEvent): string {
  const day = new Date(event.start).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const sameMinute = event.end - event.start < 60_000;
  return sameMinute ? `${day} · ${formatTime(event.start)}` : `${day} · ${formatTime(event.start)} – ${formatTime(event.end)}`;
}

const EventBlock = memo(function EventBlock({
  event,
  assets,
  size,
  protectedIds,
  pendingIds,
  onOpen,
  onReview,
}: {
  event: TimelineEvent;
  assets: MediaAsset[];
  size: number;
  protectedIds: ReadonlySet<string>;
  pendingIds: ReadonlySet<string>;
  onOpen: (asset: MediaAsset) => void;
  onReview: (event: TimelineEvent, assets: MediaAsset[]) => void;
}) {
  const shown = assets.slice(0, MAX_EVENT_THUMBS);
  const more = assets.length - shown.length;
  return (
    <View style={styles.event}>
      <View style={styles.eventHead}>
        <View style={styles.flex}>
          <Text style={styles.eventTitle}>{eventTitle(event)}</Text>
          <Text style={styles.caption}>{countLabel(assets.length, 'item')}</Text>
        </View>
        {assets.length > 1 ? (
          <Pressable
            onPress={() => onReview(event, assets)}
            accessibilityRole="button"
            accessibilityLabel={`Review this moment, ${countLabel(assets.length, 'item')}`}
            hitSlop={8}
            style={styles.reviewBtn}
          >
            <Text style={styles.reviewText}>Review</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.grid}>
        {shown.map((asset, index) => (
          <Thumb
            key={asset.id}
            asset={asset}
            size={size}
            radius={12}
            isProtected={protectedIds.has(asset.id)}
            label={
              index === shown.length - 1 && more > 0 ? `+${more}` : pendingIds.has(asset.id) ? 'Marked' : undefined
            }
            onPress={() => (index === shown.length - 1 && more > 0 ? onReview(event, assets) : onOpen(asset))}
          />
        ))}
      </View>
    </View>
  );
});

export default function MonthScreen() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const parsed = parseMonthKey(month ?? '');
  const library = useLibrary();
  const actions = useCleanupActions('Timeline');
  const { launchAssets, decidedIds } = useSessionLauncher();
  const { width } = useWindowDimensions();
  const size = Math.floor((width - 40 - GAP * 3) / 4);

  const assets = useMemo(
    () => (month ? library.assets.filter((asset) => asset.creationTime > 0 && monthKey(asset.creationTime) === month) : []),
    [library.assets, month],
  );
  const events = useMemo(() => inferEvents(assets), [assets]);
  const unreviewed = useMemo(
    () =>
      assets
        .filter((asset) => !decidedIds.has(asset.id) && !library.protectedIds.has(asset.id))
        .sort((a, b) => a.creationTime - b.creationTime),
    [assets, decidedIds, library.protectedIds],
  );

  const title = parsed ? formatMonthYear(parsed.year, parsed.month) : 'Month';

  const reviewEvent = (event: TimelineEvent, eventAssets: MediaAsset[]) => {
    launchAssets({
      id: `event:${event.id}`,
      title: `${formatCaptureDate(event.start)} moment`,
      kind: 'list',
      assets: eventAssets
        .filter((asset) => !library.protectedIds.has(asset.id))
        .sort((a, b) => a.creationTime - b.creationTime),
    });
  };

  return (
    <Screen edges={['top']}>
      <FlatList
        data={events}
        keyExtractor={(event) => event.id}
        contentContainerStyle={styles.list}
        initialNumToRender={4}
        windowSize={7}
        ListHeaderComponent={
          <View>
            <ScreenHeader
              title={title}
              subtitle={`${countLabel(assets.length, 'item')} · ${countLabel(events.length, 'moment')}`}
            />
            <View style={styles.cta}>
              <AnimatedButton
                label={unreviewed.length ? `Review photos from ${title}` : `Everything from ${title} is reviewed`}
                disabled={unreviewed.length === 0}
                onPress={() =>
                  launchAssets({ id: `month:${month}`, title, kind: 'month', assets: unreviewed })
                }
              />
              {unreviewed.length > 0 && unreviewed.length < assets.length ? (
                <Text style={styles.ctaNote}>
                  {countLabel(unreviewed.length, 'item')} left. Reviewed and protected items are skipped.
                </Text>
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <EmptyState
              icon={<CalendarDays color={colors.blue} size={32} strokeWidth={2.4} />}
              title="Nothing from this month."
              subtitle="It may have been cleaned up already."
            />
          </View>
        }
        renderItem={({ item: event }) => {
          const eventAssets = event.assetIds
            .map((id) => library.assetsById.get(id))
            .filter((asset): asset is MediaAsset => Boolean(asset));
          return (
            <EventBlock
              event={event}
              assets={eventAssets}
              size={size}
              protectedIds={library.protectedIds}
              pendingIds={actions.pendingSet}
              onOpen={actions.openPreview}
              onReview={reviewEvent}
            />
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 40,
  },
  cta: {
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 8,
  },
  ctaNote: {
    ...typography.caption,
    textAlign: 'center',
  },
  event: {
    paddingHorizontal: 20,
    marginTop: 14,
  },
  eventHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  eventTitle: {
    ...typography.cardTitle,
  },
  caption: {
    ...typography.caption,
  },
  reviewBtn: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.blueTint,
    justifyContent: 'center',
  },
  reviewText: {
    ...typography.captionStrong,
    color: colors.blue,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  empty: {
    paddingTop: 60,
    minHeight: 360,
  },
});
