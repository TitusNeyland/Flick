import { useMemo } from 'react';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarDays, ChevronRight } from 'lucide-react-native';

import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Card } from '@/components/ui/Card';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { Thumb } from '@/components/ui/Thumb';
import { buildTimeline, type TimelineMonth } from '@/domain/timeline';
import type { MediaAsset } from '@/domain/types';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, typography } from '@/theme';
import { countLabel, formatCount } from '@/utils/format';

function monthName(month: TimelineMonth): string {
  return new Date(month.year, month.month, 1).toLocaleDateString(undefined, { month: 'long' });
}

export default function TimelineScreen() {
  const library = useLibrary();
  const timeline = useMemo(() => buildTimeline(library.assets), [library.assets]);
  const sections = useMemo(
    () => timeline.map((year) => ({ key: String(year.year), year: year.year, count: year.count, data: year.months })),
    [timeline],
  );

  return (
    <Screen edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(month) => month.key}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <ScreenHeader
            title="Memory timeline"
            subtitle="Your library by year and month. Moments are grouped by time only."
          />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <EmptyState
              icon={<CalendarDays color={colors.blue} size={32} strokeWidth={2.4} />}
              title="Nothing dated yet."
              subtitle="Your timeline fills in as Flick indexes your library."
            />
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.yearRow}>
            <Text style={styles.year}>{section.year}</Text>
            <Text style={styles.caption}>{countLabel(section.count, 'item')}</Text>
          </View>
        )}
        renderItem={({ item: month }) => {
          const covers = month.coverIds
            .map((id) => library.assetsById.get(id))
            .filter((asset): asset is MediaAsset => Boolean(asset))
            .slice(0, 3);
          return (
            <View style={styles.item}>
              <Card
                onPress={() => router.push({ pathname: '/timeline/[month]', params: { month: month.key } })}
                accessibilityLabel={`${monthName(month)} ${month.year}, ${countLabel(month.count, 'item')}`}
              >
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Text style={styles.title}>{monthName(month)}</Text>
                    <Text style={styles.caption}>
                      {formatCount(month.photoCount)} photos
                      {month.videoCount ? ` · ${formatCount(month.videoCount)} videos` : ''}
                    </Text>
                  </View>
                  <View style={styles.covers}>
                    {covers.map((asset) => (
                      <Thumb key={asset.id} asset={asset} size={44} radius={12} />
                    ))}
                  </View>
                  <ChevronRight color={colors.textTertiary} size={20} />
                </View>
              </Card>
            </View>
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
  yearRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 18,
    marginBottom: 10,
  },
  year: {
    ...typography.section,
  },
  item: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  covers: {
    flexDirection: 'row',
    gap: 4,
  },
  flex: {
    flex: 1,
  },
  title: {
    ...typography.cardTitle,
  },
  caption: {
    ...typography.caption,
  },
  empty: {
    paddingTop: 60,
    minHeight: 360,
  },
});
