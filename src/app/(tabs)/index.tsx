import { memo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { AppHeader } from '@/components/AppHeader';
import { QuickCleanupCard } from '@/components/home/QuickCleanupCard';
import { ScanStatus } from '@/components/home/ScanStatus';
import { LibraryImage } from '@/components/LibraryImage';
import { useTabBarSpace } from '@/components/navigation/FlickTabBar';
import { Screen } from '@/components/Screen';
import { Icon, type IconName } from '@/components/ui/Icon';
import { MoreFromUs } from '@/components/promo/MoreFromUs';
import { PageHeading } from '@/components/ui/ScreenHeader';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { goalProgress, goalTitle } from '@/domain/goals';
import { INBOX_SIZES } from '@/domain/inbox';
import { getRecipe } from '@/domain/recipes';
import { formatBytes, summarizeStorage } from '@/domain/storage';
import { buildSuggestions, type Suggestion } from '@/domain/suggestions';
import type { MediaAsset } from '@/domain/types';
import { useCleanupStats, useInbox, useSessionLauncher } from '@/features/cleanup/hooks';
import { useActivity, useLibrary, useScan } from '@/features/library/LibraryProvider';
import { useFocusedMemo } from '@/hooks/useIsFocusedValue';
import { useNow } from '@/hooks/useNow';
import { useSession } from '@/hooks/useSession';
import { lightImpact } from '@/services/haptics';
import { colors, font, gutter, s, shadows } from '@/theme';
import { countLabel, formatCount, formatMonthYear } from '@/utils/format';

function suggestionCopy(suggestion: Suggestion): { title: string; subtitle: string } {
  const items = countLabel(suggestion.count, 'item');
  const size = suggestion.bytes != null && suggestion.bytes > 0 ? ` · ≈ ${formatBytes(suggestion.bytes)}` : '';
  switch (suggestion.recipe) {
    case 'duplicate-detox':
      return { title: 'Clear extra copies', subtitle: `${items} from your duplicate groups${size}` };
    case 'screenshot-sweep':
      return { title: 'Sweep old screenshots', subtitle: `${formatCount(suggestion.count)} ready to review${size}` };
    case 'old-memories':
      return {
        title: suggestion.month
          ? `Review photos from ${formatMonthYear(suggestion.month.year, suggestion.month.month)}`
          : 'Revisit an old month',
        subtitle: `${items} you haven't reviewed yet`,
      };
    case 'weekend-cleanup':
      return { title: 'Tidy up last weekend', subtitle: `${items} captured Saturday and Sunday` };
    case 'big-file-hunt':
      return {
        title: 'Hunt down big files',
        subtitle: suggestion.bytes != null ? `${items} biggest first${size}` : `${countLabel(suggestion.count, 'video')}, longest first`,
      };
    default:
      return { title: getRecipe(suggestion.recipe).title, subtitle: items };
  }
}

const SUGGESTION_ICON: Record<Suggestion['recipe'], IconName> = {
  'duplicate-detox': 'copy',
  'screenshot-sweep': 'images',
  'old-memories': 'clock',
  'weekend-cleanup': 'sparkles',
  'big-file-hunt': 'film',
  'one-minute': 'clock',
  'recent-clutter': 'images',
  'last-30-days': 'clock',
  'document-check': 'images',
};

// Placement of the three photos in the hero stack, straight from the mockup.
const STACK = [
  { rotate: '-19deg', left: -22, top: 13 },
  { rotate: '16deg', left: 18, top: 8 },
  { rotate: '-3deg', left: 5, top: 0 },
] as const;

function Row({
  icon,
  title,
  subtitle,
  onPress,
  accessibilityHint,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.rowIcon}>
        <Icon name={icon} size={19} color={colors.blue} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <Icon name="chevronRight" size={18} color={colors.chevron} />
    </Pressable>
  );
}

/** The hero photo stack only depends on the first three assets, so it never re-renders on a swipe. */
const HeroStack = memo(function HeroStack({ photos }: { photos: MediaAsset[] }) {
  return (
    <View style={styles.stack} pointerEvents="none">
      {photos.map((asset, index) => {
        const place = STACK[STACK.length - photos.length + index] ?? STACK[0];
        return (
          <View
            key={asset.id}
            style={[
              styles.stackPhoto,
              shadows.photoStack,
              { left: s(place.left), top: s(place.top), transform: [{ rotate: place.rotate }] },
            ]}
          >
            <View style={styles.stackClip}>
              <LibraryImage photo={asset} contentFit="cover" priority="low" />
            </View>
          </View>
        );
      })}
    </View>
  );
});

function InboxCard() {
  const inbox = useInbox();
  if (!inbox.ready) {
    return null;
  }
  if (inbox.count === 0) {
    return (
      <View style={[styles.inbox, styles.inboxDone]} accessibilityRole="summary">
        <View style={[styles.inboxIcon, styles.inboxIconDone]}>
          <Icon name="checkCircle" size={20} color={colors.limeNoticeInk} />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.inboxTitle, styles.inboxDoneText]}>You're caught up</Text>
          <Text style={[styles.inboxSub, styles.inboxDoneText]}>Nothing new since your last cleanup.</Text>
        </View>
      </View>
    );
  }
  const noun = inbox.candidates.every((asset) => asset.mediaType === 'video') ? 'video' : 'photo';
  return (
    <View style={styles.inbox} accessibilityRole="summary">
      <View style={styles.inboxHead}>
        <View style={styles.inboxIcon}>
          <Icon name="sparkles" size={18} color={colors.blue} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.inboxEyebrow}>NEW SINCE YOUR LAST CLEANUP</Text>
          <Text style={styles.inboxTitle}>{countLabel(inbox.count, `new ${noun}`)} to review</Text>
        </View>
        <Pressable
          onPress={() =>
            Alert.alert('Mark everything as seen?', 'These items stay in your library. The inbox starts fresh from now.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Mark as seen', onPress: () => void inbox.markCaughtUp() },
            ])
          }
          accessibilityRole="button"
          accessibilityLabel="Mark everything as seen"
          hitSlop={10}
        >
          <Icon name="x" size={14} color={colors.chevron} />
        </Pressable>
      </View>
      <View style={styles.inboxChips}>
        {INBOX_SIZES.filter((size) => size == null || size < inbox.count || size === INBOX_SIZES[0]).map((size) => {
          const label = size == null ? `All ${formatCount(inbox.count)}` : `Review ${Math.min(size, inbox.count)}`;
          return (
            <Pressable
              key={size ?? 'all'}
              onPress={() => {
                void lightImpact();
                inbox.launch(size);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${label} new ${noun}s`}
              style={({ pressed }) => [styles.inboxChip, size == null && styles.inboxChipPrimary, pressed && styles.pressed]}
            >
              <Text style={[styles.inboxChipText, size == null && styles.inboxChipTextPrimary]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

interface Tile {
  key: string;
  title: string;
  icon: IconName;
  iconColor: string;
  status: string;
  count: number;
  onPress: () => void;
}

export default function HomeScreen() {
  const library = useLibrary();
  const { scan } = useScan();
  const activity = useActivity();
  const session = useSession();
  const stats = useCleanupStats();
  const tabSpace = useTabBarSpace();
  const { decidedIds, launchRecipe } = useSessionLauncher();
  const now = useNow();
  const [showAllCleanups, setShowAllCleanups] = useState(false);

  // Storage totals and suggestions scan the whole index; they only recompute while Home is on screen.
  const summary = useFocusedMemo(
    () => summarizeStorage(library.assets, session.pendingIds, library.history),
    [library.assets, library.history, session.pendingIds],
  );

  const suggestions = useFocusedMemo(
    () =>
      buildSuggestions({
        assets: library.assets,
        decidedIds,
        protectedIds: library.protectedIds,
        duplicateGroups: library.duplicateGroups.filter((group) => !library.dismissedGroups.has(group.id)),
        now,
        ocrLengths: library.ocrLengths,
      }),
    [decidedIds, library.assets, library.dismissedGroups, library.duplicateGroups, library.ocrLengths, library.protectedIds, now],
  );

  const stackPhotos = useFocusedMemo(() => library.assets.slice(0, 3), [library.assets]);

  const indexing = !library.ready || (scan.running && scan.stage === 'library' && library.assets.length === 0);
  const analysisPending = scan.lastCompletedAt == null && scan.running;

  const analysisStatus = (value: number, found: string, scanning = 'Scanning…'): string => {
    if (!library.nativeAnalysis) {
      return 'Needs the iOS build';
    }
    if (value === 0 && analysisPending) {
      return scanning;
    }
    return value === 0 ? 'All clear' : found;
  };
  const metadataStatus = (value: number, found: string): string =>
    indexing ? 'Scanning…' : value === 0 ? 'None found' : found;

  const progress = session.progress;
  const canContinue =
    session.selectedCollection != null && progress.reviewed > 0 && progress.reviewed < progress.total;
  const firstGoal = activity.goals.find((goal) => goal.completedAt == null);

  // Tiles with something to do come first; empty ones only show under "View all".
  const tiles: Tile[] = [
    {
      key: 'duplicates',
      title: 'Duplicates',
      icon: 'copy',
      iconColor: colors.blue,
      count: stats.duplicates.groups,
      status: analysisStatus(stats.duplicates.groups, countLabel(stats.duplicates.groups, 'group')),
      onPress: () => router.push('/cleanup/duplicates'),
    },
    {
      key: 'showdown',
      title: 'Shot Showdown',
      icon: 'images',
      iconColor: colors.limeIcon,
      count: stats.similar.groups,
      status: analysisStatus(stats.similar.groups, `${countLabel(stats.similar.groups, 'set')} to compare`, 'Finding matches'),
      onPress: () => router.push('/cleanup/showdown'),
    },
    {
      key: 'blurry',
      title: 'Blurry',
      icon: 'camera',
      iconColor: colors.peachIcon,
      count: stats.blurry,
      status: analysisStatus(stats.blurry, `${countLabel(stats.blurry, 'photo')} to check`),
      onPress: () => router.push('/cleanup/blurry'),
    },
    {
      key: 'videos',
      title: 'Large videos',
      icon: 'film',
      iconColor: colors.yellowIcon,
      count: stats.largeVideos.count,
      status: metadataStatus(stats.largeVideos.count, countLabel(stats.largeVideos.count, 'video')),
      onPress: () => router.push({ pathname: '/cleanup/videos', params: { kind: 'large' } }),
    },
    {
      key: 'screenshots',
      title: 'Screenshots',
      icon: 'images',
      iconColor: colors.blue,
      count: stats.screenshots,
      status: metadataStatus(stats.screenshots, countLabel(stats.screenshots, 'screenshot')),
      onPress: () => router.push('/cleanup/screenshots'),
    },
    {
      key: 'recordings',
      title: 'Recordings',
      icon: 'film',
      iconColor: colors.peachIcon,
      count: stats.screenRecordings,
      status: metadataStatus(stats.screenRecordings, countLabel(stats.screenRecordings, 'recording')),
      onPress: () => router.push({ pathname: '/cleanup/videos', params: { kind: 'recordings' } }),
    },
  ];
  const ordered = [...tiles].sort((a, b) => Number(b.count > 0) - Number(a.count > 0));
  const visibleTiles = showAllCleanups ? ordered : ordered.slice(0, 4);
  const tileRows: Tile[][] = [];
  for (let index = 0; index < visibleTiles.length; index += 2) {
    tileRows.push(visibleTiles.slice(index, index + 2));
  }

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: tabSpace + s(18) }} showsVerticalScrollIndicator={false}>
        <AppHeader />

        <View style={styles.body}>
          <PageHeading
            hero
            eyebrow="Your camera roll, reimagined"
            title={'Make space\nfor more.'}
            subtitle="Less clutter. More of what matters."
          />

          <Pressable
            onPress={() => router.navigate('/swipe')}
            accessibilityRole="button"
            accessibilityLabel={
              canContinue
                ? `Continue ${session.selectedCollection?.title}, ${formatCount(progress.reviewed)} of ${formatCount(progress.total)} reviewed`
                : 'Start your next clean-up'
            }
            style={({ pressed }) => [styles.feature, pressed && styles.featurePressed]}
          >
            <View style={styles.featureText}>
              <Text style={styles.featureEyebrow}>{canContinue ? 'PICK UP WHERE YOU LEFT OFF' : 'READY WHEN YOU ARE'}</Text>
              <Text style={styles.featureTitle}>{canContinue ? 'Continue your\nclean-up' : 'Start your\nnext clean-up'}</Text>
              {canContinue ? (
                <Text style={styles.featureProgress} numberOfLines={1}>
                  {session.selectedCollection?.title} · {formatCount(progress.reviewed)} of {formatCount(progress.total)}
                </Text>
              ) : null}
              <View style={styles.featureButton}>
                <Text style={styles.featureButtonText}>{canContinue ? 'Keep swiping' : 'Start swiping'}   →</Text>
              </View>
            </View>
            <HeroStack photos={stackPhotos} />
          </Pressable>

          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Text style={styles.metricValue} numberOfLines={1}>
                {formatCount(summary.total.count)}
              </Text>
              <Text style={styles.metricLabel}>Library items</Text>
            </View>
            <View style={styles.metricRule} />
            <View style={styles.metric}>
              <Text style={styles.metricValue} numberOfLines={1}>
                {formatCount(summary.videoCount)}
              </Text>
              <Text style={styles.metricLabel}>Videos</Text>
            </View>
            <View style={styles.metricRule} />
            <Pressable
              onPress={() => router.push('/review')}
              disabled={session.pendingCount === 0}
              accessibilityRole="button"
              accessibilityLabel={`${countLabel(session.pendingCount, 'item')} to delete. Review`}
              hitSlop={8}
              style={styles.metric}
            >
              <Text style={styles.metricValue} numberOfLines={1}>
                {formatCount(session.pendingCount)}
              </Text>
              <Text style={styles.metricLabel}>To delete</Text>
            </Pressable>
          </View>

          <InboxCard />

          {scan.running && scan.stage ? (
            <View style={styles.scan}>
              <ScanStatus />
            </View>
          ) : null}

          {activity.completedGoal ? (
            <Pressable
              onPress={activity.clearCompletedGoal}
              accessibilityRole="button"
              accessibilityLabel={`Goal reached: ${goalTitle(activity.completedGoal)}. Dismiss`}
              style={styles.goalDone}
            >
              <Icon name="checkCircle" size={20} color={colors.limeNoticeInk} />
              <View style={styles.flex}>
                <Text style={styles.goalDoneTitle}>Goal reached</Text>
                <Text style={styles.goalDoneSub}>{goalTitle(activity.completedGoal)}. Nicely done.</Text>
              </View>
              <Icon name="x" size={14} color={colors.limeNoticeInk} />
            </Pressable>
          ) : null}
        </View>

        <SectionHeader
          title="Quick cleanup"
          actionLabel={showAllCleanups ? 'Show less' : 'View all'}
          onAction={() => setShowAllCleanups((value) => !value)}
        />
        <View style={styles.body}>
          <View style={styles.grid}>
            {tileRows.map((row) => (
              <View key={row.map((tile) => tile.key).join('-')} style={styles.gridRow}>
                {row.map((tile) => (
                  <QuickCleanupCard
                    key={tile.key}
                    title={tile.title}
                    icon={tile.icon}
                    iconColor={tile.iconColor}
                    status={tile.status}
                    onPress={tile.onPress}
                  />
                ))}
                {row.length === 1 ? <View style={styles.flex} /> : null}
              </View>
            ))}
          </View>
        </View>

        {suggestions.length > 0 ? (
          <>
            <SectionHeader title="Picked for you" actionLabel="More" onAction={() => router.push('/recipes')} />
            <View style={styles.body}>
              {suggestions.map((suggestion) => {
                const copy = suggestionCopy(suggestion);
                return (
                  <Row
                    key={suggestion.id}
                    icon={SUGGESTION_ICON[suggestion.recipe]}
                    title={copy.title}
                    subtitle={copy.subtitle}
                    accessibilityHint="Starts a swipe session"
                    onPress={() => {
                      const started = launchRecipe(suggestion.recipe, suggestion.params, copy.title);
                      if (started === 0) {
                        Alert.alert('All done here', 'Everything in this set has already been reviewed.');
                      }
                    }}
                  />
                );
              })}
            </View>
          </>
        ) : null}

        <SectionHeader title="Your progress" tight />
        <View style={styles.body}>
          {session.pendingCount > 0 ? (
            <Row
              icon="trash"
              title="Review deletions"
              subtitle={`${countLabel(session.pendingCount, 'item')} waiting for your OK${
                summary.pending.bytes > 0
                  ? ` · ≈ ${formatBytes(summary.pending.bytes)}${summary.pending.unsized > 0 ? '+' : ''}`
                  : ''
              }`}
              onPress={() => router.push('/review')}
            />
          ) : null}
          {session.activity.keptIds.length > 0 ? (
            <Row
              icon="heart"
              title="Organize your keepers"
              subtitle={`${countLabel(session.activity.keptIds.length, 'photo')} kept this cleanup`}
              onPress={() => router.push('/keepers')}
            />
          ) : null}
          <Row
            icon="flag"
            title="Your goals"
            subtitle={
              firstGoal
                ? `${goalTitle(firstGoal)} · ${formatCount(goalProgress(firstGoal, activity.counters))} of ${formatCount(firstGoal.target)}`
                : 'Pick a gentle target'
            }
            onPress={() => router.push('/goals')}
          />
          <Row
            icon="checkCircle"
            title="Cleanup history"
            subtitle={library.history.length ? countLabel(library.history.length, 'cleanup') : 'No cleanups yet'}
            onPress={() => router.push('/history')}
          />
        </View>

        <MoreFromUs tight />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: gutter,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  feature: {
    minHeight: s(160),
    backgroundColor: colors.blue,
    borderRadius: s(21),
    paddingVertical: s(21),
    paddingHorizontal: s(20),
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  featurePressed: {
    backgroundColor: colors.blueDeep,
  },
  featureText: {
    zIndex: 3,
    maxWidth: '62%',
  },
  featureEyebrow: {
    ...font(9, 'bold', { letterSpacing: 1.3, lineHeight: 11, color: colors.blueOnBlue }),
    marginBottom: s(8),
  },
  featureTitle: {
    ...font(19, 'bold', { letterSpacing: -0.55, lineHeight: 21.5, color: colors.white }),
  },
  featureProgress: {
    ...font(10, 'semibold', { lineHeight: 12, color: colors.blueOnBlue }),
    marginTop: s(6),
    fontVariant: ['tabular-nums'],
  },
  featureButton: {
    alignSelf: 'flex-start',
    marginTop: s(12),
    backgroundColor: colors.white,
    borderRadius: s(9),
    paddingVertical: s(10),
    paddingHorizontal: s(12),
  },
  featureButtonText: {
    ...font(11, 'bold', { lineHeight: 13.5, color: colors.blueInk }),
  },
  stack: {
    position: 'absolute',
    right: s(25),
    top: s(28),
    width: s(110),
    height: s(122),
    transform: [{ rotate: '7deg' }],
  },
  stackPhoto: {
    position: 'absolute',
    width: s(79),
    height: s(99),
    borderRadius: s(12),
    borderWidth: s(3),
    borderColor: colors.white,
    backgroundColor: colors.white,
  },
  stackClip: {
    flex: 1,
    borderRadius: s(9),
    overflow: 'hidden',
    backgroundColor: colors.blueTint,
  },
  metrics: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: s(18),
    paddingHorizontal: s(3),
    paddingBottom: s(12),
  },
  metric: {
    gap: s(3),
  },
  metricValue: {
    ...font(20, 'bold', { letterSpacing: -0.7, lineHeight: 24 }),
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    ...font(10, 'regular', { lineHeight: 12, color: '#8D8E93' }),
  },
  metricRule: {
    width: 1,
    height: s(30),
    backgroundColor: '#EAE8E1',
  },
  inbox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: s(15),
    padding: s(13),
    marginBottom: s(8),
  },
  inboxDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    backgroundColor: colors.limeNotice,
    borderColor: colors.limeNotice,
  },
  inboxDoneText: {
    color: colors.limeNoticeInk,
  },
  inboxHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  inboxIcon: {
    width: s(36),
    height: s(36),
    borderRadius: s(11),
    backgroundColor: colors.blueTintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxIconDone: {
    backgroundColor: colors.lime,
  },
  inboxEyebrow: {
    ...font(9, 'bold', { letterSpacing: 1.2, lineHeight: 11, color: colors.blue }),
    marginBottom: s(3),
  },
  inboxTitle: {
    ...font(13, 'bold', { lineHeight: 16 }),
  },
  inboxSub: {
    ...font(10, 'regular', { lineHeight: 12.5, color: colors.textSecondary }),
    marginTop: s(3),
  },
  inboxChips: {
    flexDirection: 'row',
    gap: s(6),
    marginTop: s(12),
  },
  inboxChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: s(9),
    borderRadius: s(9),
    backgroundColor: colors.blueTint,
  },
  inboxChipPrimary: {
    backgroundColor: colors.blue,
  },
  inboxChipText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blueInk }),
    fontVariant: ['tabular-nums'],
  },
  inboxChipTextPrimary: {
    color: colors.white,
  },
  scan: {
    marginBottom: s(6),
  },
  goalDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: colors.limeNotice,
    borderRadius: s(12),
    paddingVertical: s(12),
    paddingHorizontal: s(10),
    marginBottom: s(6),
  },
  goalDoneTitle: {
    ...font(11, 'bold', { lineHeight: 13.5, color: colors.limeNoticeInk }),
  },
  goalDoneSub: {
    ...font(9, 'regular', { lineHeight: 12, color: colors.limeNoticeInk }),
    marginTop: s(3),
  },
  grid: {
    gap: s(10),
  },
  gridRow: {
    flexDirection: 'row',
    gap: s(10),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    backgroundColor: colors.surface,
    borderRadius: s(13),
    padding: s(12),
    marginBottom: s(8),
  },
  rowIcon: {
    width: s(35),
    height: s(35),
    borderRadius: s(10),
    backgroundColor: colors.blueTintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    ...font(12, 'bold', { lineHeight: 14.5 }),
  },
  rowSub: {
    ...font(10, 'regular', { lineHeight: 12, color: '#898B90' }),
    marginTop: s(4),
  },
});
