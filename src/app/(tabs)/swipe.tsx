import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ImageOff, Lock, SkipForward, Sparkles } from 'lucide-react-native';

import { AlbumSelector } from '@/components/AlbumSelector';
import { AppHeader } from '@/components/AppHeader';
import { EmptyState } from '@/components/EmptyState';
import { LimitedAccessBanner } from '@/components/LimitedAccessBanner';
import { MilestoneToast } from '@/components/MilestoneToast';
import { useTabBarSpace } from '@/components/navigation/FlickTabBar';
import { PhotoCardSkeleton } from '@/components/PhotoCard';
import { KiloBanner } from '@/components/promo/KiloBanner';
import { ProgressIndicator } from '@/components/ProgressIndicator';
import { Screen } from '@/components/Screen';
import { SessionComplete } from '@/components/SessionComplete';
import { SwipeActions } from '@/components/SwipeActions';
import { SwipeOptionsSheet } from '@/components/SwipeOptionsSheet';
import { SwipeStack, type SwipeStackHandle } from '@/components/SwipeStack';
import { Icon } from '@/components/ui/Icon';
import { PhotoActionSheet } from '@/components/ui/PhotoActionSheet';
import { useToast } from '@/components/ui/Toast';
import { useActivity, useLibrary, useScan } from '@/features/library/LibraryProvider';
import { openSystemSettings } from '@/features/media-library/permissions';
import { useSwipeBanner } from '@/features/promo/useSwipeBanner';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSession } from '@/hooks/useSession';
import { selectionHaptic } from '@/services/haptics';
import { colors, font, gutter, s } from '@/theme';
import type { PhotoCollection, SwipeAction } from '@/types';
import { countLabel, formatCount } from '@/utils/format';

const SESSION_TICK_SECONDS = 15;
/** A little longer than a bottom sheet's closing animation. */
const SHEET_CLOSE_MS = 350;

export default function SwipeScreen() {
  const session = useSession();
  const library = useLibrary();
  const { setInteractive } = useScan();
  const { reportSessionSeconds } = useActivity();
  const reduceMotion = useReducedMotion();
  const stackRef = useRef<SwipeStackHandle>(null);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const tabSpace = useTabBarSpace();
  const { toast, showToast } = useToast(130);
  const swiping = session.status === 'ready' && session.currentPhoto !== null;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setInteractive(true);
      return () => {
        setFocused(false);
        setInteractive(false);
      };
    }, [setInteractive]),
  );

  useEffect(() => {
    if (!focused || !swiping) {
      return;
    }
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        reportSessionSeconds(SESSION_TICK_SECONDS);
      }
    }, SESSION_TICK_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [focused, reportSessionSeconds, swiping]);

  const { currentPhoto, setPreviewPhoto, decide, skip } = session;

  const openPreview = useCallback(() => {
    if (!currentPhoto) {
      return;
    }
    setPreviewPhoto(currentPhoto);
    router.push('/preview');
  }, [currentPhoto, setPreviewPhoto]);

  const openMenu = useCallback(() => {
    void selectionHaptic();
    setMenuOpen(true);
  }, []);

  const { resetSource, sortOrder } = session;
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** Bottom edge of the Keep/Delete row; the Kilo banner's hop stops just below it. */
  const [actionsBottom, setActionsBottom] = useState<number | null>(null);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (confirmTimer.current) {
        clearTimeout(confirmTimer.current);
      }
    },
    [],
  );

  /** Asks before starting a source over. Waits for any open sheet to finish closing, or iOS drops the alert. */
  const confirmReset = useCallback(
    (source: PhotoCollection, reviewed: number) => {
      if (confirmTimer.current) {
        clearTimeout(confirmTimer.current);
      }
      confirmTimer.current = setTimeout(() => {
        confirmTimer.current = null;
        Alert.alert(
          `Start ${source.title} over?`,
          `${countLabel(reviewed, 'photo')} you've reviewed here will come back, starting from the ${
            sortOrder === 'oldest' ? 'oldest' : 'newest'
          }. Photos marked for deletion stay in Review deletions until you decide.`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Start over', onPress: () => void resetSource(source.id) },
          ],
        );
      }, SHEET_CLOSE_MS);
    },
    [resetSource, sortOrder],
  );

  const banner = useSwipeBanner();
  const { noteSwipe } = banner;
  const commit = useCallback(
    (action: SwipeAction) => {
      if (decide(action)) {
        noteSwipe();
      }
    },
    [decide, noteSwipe],
  );

  const skipCard = useCallback(() => {
    if (skip()) {
      void selectionHaptic();
    }
  }, [skip]);

  const selector = (
    <AlbumSelector
      collections={session.collections}
      recent={session.recentSources}
      selected={session.selectedCollection}
      visible={albumOpen}
      onOpen={() => setAlbumOpen(true)}
      onClose={() => setAlbumOpen(false)}
      onSelect={session.selectCollection}
      reviewedCounts={session.reviewedCounts}
      onReset={(collection) => confirmReset(collection, session.reviewedCounts[collection.id] ?? 0)}
    />
  );

  const currentSource = session.selectedCollection;
  const currentReviewed = currentSource ? (session.reviewedCounts[currentSource.id] ?? 0) : 0;
  const optionsSheet = (
    <SwipeOptionsSheet
      visible={optionsOpen}
      onClose={() => setOptionsOpen(false)}
      order={sortOrder}
      onOrder={session.setSortOrder}
      sourceTitle={currentSource?.title ?? 'All Photos'}
      reviewed={currentReviewed}
      onStartOver={() => {
        setOptionsOpen(false);
        if (currentSource) {
          confirmReset(currentSource, currentReviewed);
        }
      }}
      onResetOther={() => {
        setOptionsOpen(false);
        if (confirmTimer.current) {
          clearTimeout(confirmTimer.current);
        }
        confirmTimer.current = setTimeout(() => {
          confirmTimer.current = null;
          setAlbumOpen(true);
        }, SHEET_CLOSE_MS);
      }}
    />
  );

  if (session.status === 'permission-denied') {
    return (
      <Screen edges={['top']} style={{ paddingBottom: tabSpace }}>
        <AppHeader />
        <EmptyState
          icon={<Lock color={colors.blue} size={32} strokeWidth={2.4} />}
          title="Photo access is turned off."
          subtitle="Turn on photo access in Settings so Flick can show your camera roll."
          actionLabel="Open Settings"
          onAction={() => {
            void openSystemSettings();
          }}
          secondaryLabel="I've allowed access"
          onSecondary={() => {
            void session.refreshPermission();
          }}
        />
      </Screen>
    );
  }

  if (session.status === 'error') {
    return (
      <Screen edges={['top']} style={{ paddingBottom: tabSpace }}>
        <AppHeader />
        <EmptyState
          icon={<ImageOff color={colors.coral} size={32} strokeWidth={2.4} />}
          title="We couldn't load this."
          subtitle={session.error ?? 'Give it another try in a moment.'}
          actionLabel="Try again"
          onAction={session.retryLoad}
        />
      </Screen>
    );
  }

  if (session.status === 'empty') {
    const emptySource = session.selectedCollection;
    const kind = emptySource?.kind;
    return (
      <Screen edges={['top']} style={{ paddingBottom: tabSpace }}>
        <AppHeader />
        <EmptyState
          icon={<Sparkles color={colors.blue} size={32} strokeWidth={2.4} />}
          title={kind === 'recipe' || kind === 'list' ? 'Nothing left to review here.' : 'Nothing here yet.'}
          subtitle={
            kind === 'screenshots'
              ? 'No screenshots in this library.'
              : kind === 'videos'
                ? 'No videos in this library.'
                : 'Everything in this set has already been reviewed. Try another one.'
          }
          actionLabel="Choose something else"
          onAction={() => setAlbumOpen(true)}
          // Everything here may have been reviewed from another source; this brings it back.
          secondaryLabel={emptySource && (emptySource.assetCount ?? 0) > 0 ? 'Start over' : undefined}
          onSecondary={emptySource ? () => void resetSource(emptySource.id) : undefined}
        />
        {selector}
      </Screen>
    );
  }

  if (session.status === 'complete') {
    return (
      <Screen edges={['top']} style={{ paddingBottom: tabSpace }}>
        <AppHeader />
        <SessionComplete
          sourceTitle={session.selectedCollection?.title ?? 'All Photos'}
          reviewed={session.progress.reviewed}
          kept={session.progress.kept}
          keptThisCleanup={session.activity.keptIds.length}
          pending={session.pendingCount}
          onReview={() => router.push('/review')}
          onKeepers={() => router.push('/keepers')}
          onChooseSource={() => setAlbumOpen(true)}
          onRestart={() => {
            if (currentSource) {
              void resetSource(currentSource.id);
            }
          }}
        />
        {selector}
      </Screen>
    );
  }

  const currentAsset = currentPhoto ? (library.assetsById.get(currentPhoto.id) ?? null) : null;

  return (
    <Screen edges={['top']} style={{ paddingBottom: tabSpace + s(18) }}>
      <AppHeader />
      <ProgressIndicator
        title={session.selectedCollection?.title ?? 'All photos'}
        onPressTitle={() => setAlbumOpen(true)}
        reviewed={session.progress.reviewed}
        total={session.progress.total}
        reduceMotion={reduceMotion}
        orderLabel={sortOrder === 'oldest' ? 'Oldest first' : null}
        onOptions={() => {
          void selectionHaptic();
          setOptionsOpen(true);
        }}
      />
      {session.permission.access === 'limited' ? (
        <LimitedAccessBanner
          onPress={() => {
            void session.expandAccess();
          }}
        />
      ) : null}
      <View style={styles.stack}>
        {session.status === 'loading' && !session.currentPhoto ? (
          <View style={styles.skeleton}>
            <PhotoCardSkeleton />
          </View>
        ) : (
          <SwipeStack
            ref={stackRef}
            current={session.currentPhoto}
            next={session.nextPhoto}
            upcoming={session.upcomingPhotos}
            incomingFrom={session.lastIncoming}
            reduceMotion={reduceMotion}
            disabled={!session.currentPhoto}
            onCommit={commit}
            onPreview={openPreview}
            onLongPress={currentAsset ? openMenu : undefined}
          />
        )}
        <MilestoneToast message={session.milestone} />
      </View>
      <View style={styles.captionRow}>
        <Text style={styles.caption}>Swipe left to clear · right to keep</Text>
        {session.canSkip ? (
          <Pressable
            onPress={skipCard}
            accessibilityRole="button"
            accessibilityLabel="Skip this photo for now"
            accessibilityHint="It comes back later in this session and does not count as reviewed"
            hitSlop={10}
            style={styles.skip}
          >
            <SkipForward color={colors.textSecondary} size={12} strokeWidth={2.4} />
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        ) : null}
      </View>
      <View onLayout={(event) => setActionsBottom(event.nativeEvent.layout.y + event.nativeEvent.layout.height)}>
        <SwipeActions
          onDelete={() => stackRef.current?.swipe('delete')}
          onKeep={() => stackRef.current?.swipe('keep')}
          onUndo={() => {
            session.undo();
          }}
          canUndo={session.canUndo}
          disabled={!session.currentPhoto}
        />
      </View>
      <View style={styles.pending}>
        <View style={styles.pendingLeft}>
          <Icon name="trash" size={15} color={PENDING_INK} />
          <Text style={styles.pendingText} numberOfLines={1}>
            {formatCount(session.pendingCount)} marked for deletion
          </Text>
        </View>
        {session.pendingCount > 0 ? (
          <Pressable
            onPress={() => router.push('/review')}
            accessibilityRole="button"
            accessibilityLabel={`Review deletions, ${session.pendingCount} selected`}
            hitSlop={12}
          >
            <Text style={styles.review}>Review →</Text>
          </Pressable>
        ) : null}
      </View>
      {banner.visible ? (
        <KiloBanner
          bottom={tabSpace + s(2)}
          ceiling={actionsBottom}
          reduceMotion={reduceMotion}
          onClose={banner.hide}
        />
      ) : null}
      {selector}
      {optionsSheet}
      <PhotoActionSheet
        asset={currentAsset}
        visible={menuOpen && currentAsset !== null}
        onClose={() => setMenuOpen(false)}
        sourceTitle={session.selectedCollection?.title ?? 'All Photos'}
        onChanged={(text) => showToast({ text })}
        extra={
          session.canSkip
            ? [
                {
                  label: 'Skip for now',
                  icon: <SkipForward color={colors.blue} size={18} strokeWidth={2.3} />,
                  onPress: skipCard,
                },
              ]
            : []
        }
      />
      {toast}
    </Screen>
  );
}

const PENDING_INK = '#8B8C91';

const styles = StyleSheet.create({
  stack: {
    flex: 1,
    position: 'relative',
  },
  skeleton: {
    flex: 1,
    marginHorizontal: gutter + s(4),
    marginTop: s(8),
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(12),
    marginTop: s(14),
    marginBottom: s(9),
    paddingHorizontal: gutter,
  },
  caption: {
    ...font(11, 'regular', { lineHeight: 13.5, color: colors.textTertiary }),
    textAlign: 'center',
  },
  skip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(3),
    paddingVertical: s(3),
    paddingHorizontal: s(8),
    borderRadius: s(8),
    backgroundColor: colors.surfaceSunken,
  },
  skipText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.textSecondary }),
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    marginTop: s(14),
  },
  pendingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    flexShrink: 1,
  },
  pendingText: {
    ...font(10, 'regular', { lineHeight: 12, color: PENDING_INK }),
    fontVariant: ['tabular-nums'],
  },
  review: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.blue }),
  },
});
