import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { Icon } from '@/components/ui/Icon';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { formatBytes } from '@/domain/storage';
import { dayKey } from '@/domain/timeline';
import type { CleanupHistoryEntry } from '@/domain/types';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, font, gutter, s } from '@/theme';
import { countLabel, formatCount, formatTime } from '@/utils/format';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function statusCopy(entry: CleanupHistoryEntry): { text: string; tint: string; ink: string } | null {
  if (entry.status === 'partial') {
    return { text: `${formatCount(entry.failed)} couldn't be deleted`, tint: colors.yellowTint, ink: colors.yellowInk };
  }
  if (entry.status === 'failed') {
    return { text: 'Deletion failed', tint: colors.coralTint, ink: colors.coralInk };
  }
  return null;
}

/** "TODAY · NOV 13", "YESTERDAY · NOV 12", then "NOV 2, 2026". */
function dateLabel(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const short = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();
  if (timestamp >= startOfToday) {
    return `TODAY · ${short}`;
  }
  if (timestamp >= startOfToday - 86_400_000) {
    return `YESTERDAY · ${short}`;
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
}

export default function HistoryScreen() {
  const library = useLibrary();
  const history = library.history;
  const totals = history.reduce(
    (acc, entry) => ({
      deleted: acc.deleted + entry.deleted,
      bytes: acc.bytes + entry.bytesRemoved,
      unsized: acc.unsized + entry.unsized,
    }),
    { deleted: 0, bytes: 0, unsized: 0 },
  );

  return (
    <Screen edges={['top']}>
      <FlatList
        data={history}
        keyExtractor={(entry) => entry.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            <ScreenHeader eyebrow="Your progress" title="Cleanup history" subtitle="A little progress adds up." />
            <View style={styles.body}>
              <View style={styles.summary}>
                <View style={styles.summaryIcon}>
                  <Icon name="checkCircle" size={26} color={colors.white} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.summaryTitle} numberOfLines={1} adjustsFontSizeToFit>
                    {countLabel(totals.deleted, 'photo')} removed
                  </Text>
                  <Text style={styles.summarySub} numberOfLines={1}>
                    So far with Flick
                    {totals.bytes > 0 ? ` · ≈ ${formatBytes(totals.bytes)}${totals.unsized ? '+' : ''} freed` : ''}
                  </Text>
                </View>
              </View>
            </View>
            <SectionHeader title="Recent activity" tight />
          </View>
        }
        ListEmptyComponent={
          <View style={styles.body}>
            <View style={styles.item}>
              <Text style={styles.emptyTitle}>No cleanups yet</Text>
              <Text style={styles.emptySub}>Every time you confirm a deletion, a summary shows up here.</Text>
            </View>
          </View>
        }
        renderItem={({ item: entry, index }) => {
          const status = statusCopy(entry);
          const previous = history[index - 1];
          const newDay = !previous || dayKey(previous.createdAt) !== dayKey(entry.createdAt);
          return (
            <View style={styles.body}>
              {newDay ? (
                <Text style={[styles.date, index === 0 && styles.dateFirst]}>{dateLabel(entry.createdAt)}</Text>
              ) : (
                <View style={styles.sameDayGap} />
              )}
              <View style={styles.item}>
                <View style={styles.head}>
                  <View style={styles.icon}>
                    <Icon name="images" size={22} color={colors.blue} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.title} numberOfLines={1}>
                      {entry.sources.length ? entry.sources.join(', ') : 'Cleanup'}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {formatTime(entry.createdAt)} · {formatCount(entry.reviewed)} reviewed
                    </Text>
                  </View>
                </View>
                {status ? (
                  <View style={[styles.badge, { backgroundColor: status.tint }]}>
                    <Text style={[styles.badgeText, { color: status.ink }]}>{status.text}</Text>
                  </View>
                ) : null}
                <View style={styles.metrics}>
                  <Stat label="Kept" value={formatCount(entry.kept)} />
                  <Stat label="Deleted" value={formatCount(entry.deleted)} />
                  <Stat
                    label={entry.bytesRemoved > 0 ? 'Freed' : entry.deleted > 0 ? 'Size unknown' : 'Freed'}
                    value={
                      entry.bytesRemoved > 0 ? `${formatBytes(entry.bytesRemoved)}${entry.unsized ? '+' : ''}` : '—'
                    }
                  />
                </View>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.body}>
            <View style={styles.help}>
              <Icon name="info" size={19} color="#92959D" />
              <Text style={styles.helpText}>
                Photos deleted on iPhone may remain in Recently Deleted until removed by iOS.
              </Text>
            </View>
          </View>
        }
      />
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
  summary: {
    backgroundColor: colors.blue,
    borderRadius: s(17),
    padding: s(21),
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(13),
    marginTop: s(6),
    marginBottom: s(27),
  },
  summaryIcon: {
    width: s(40),
    height: s(40),
    borderRadius: s(12),
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTitle: {
    ...font(18, 'bold', { lineHeight: 22, color: colors.white }),
    fontVariant: ['tabular-nums'],
  },
  summarySub: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#E4E8FF' }),
    marginTop: s(5),
  },
  date: {
    ...font(10, 'bold', { letterSpacing: 1.2, lineHeight: 12, color: '#92959A' }),
    marginTop: s(22),
    marginBottom: s(11),
  },
  dateFirst: {
    marginTop: -s(1),
  },
  sameDayGap: {
    height: s(10),
  },
  item: {
    backgroundColor: colors.surface,
    borderRadius: s(15),
    padding: s(16),
    borderWidth: 1,
    borderColor: '#F0EEE9',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  icon: {
    width: s(39),
    height: s(39),
    borderRadius: s(11),
    backgroundColor: '#EBEDFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...font(14, 'bold', { lineHeight: 17 }),
  },
  sub: {
    ...font(11, 'regular', { lineHeight: 13.5, color: '#8A8D95' }),
    marginTop: s(5),
    fontVariant: ['tabular-nums'],
  },
  badge: {
    alignSelf: 'flex-start',
    paddingVertical: s(6),
    paddingHorizontal: s(9),
    borderRadius: s(8),
    marginTop: s(12),
  },
  badgeText: {
    ...font(10, 'bold', { lineHeight: 12 }),
  },
  metrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: s(8),
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: s(16),
    paddingTop: s(15),
  },
  stat: {
    flex: 1,
  },
  statValue: {
    ...font(20, 'bold', { lineHeight: 24 }),
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8D9098' }),
  },
  emptyTitle: {
    ...font(14, 'bold', { lineHeight: 17 }),
  },
  emptySub: {
    ...font(11, 'regular', { lineHeight: 16, color: '#8A8D95' }),
    marginTop: s(5),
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
