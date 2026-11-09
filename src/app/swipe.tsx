import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ImageOff, Lock, Sparkles, Trash2 } from 'lucide-react-native';

import { AlbumChip, AlbumSelector } from '@/components/AlbumSelector';
import { AppHeader } from '@/components/AppHeader';
import { EmptyState } from '@/components/EmptyState';
import { LimitedAccessBanner } from '@/components/LimitedAccessBanner';
import { MilestoneToast } from '@/components/MilestoneToast';
import { PhotoCardSkeleton } from '@/components/PhotoCard';
import { ProgressIndicator } from '@/components/ProgressIndicator';
import { Screen } from '@/components/Screen';
import { SwipeActions } from '@/components/SwipeActions';
import { SwipeStack, type SwipeStackHandle } from '@/components/SwipeStack';
import { openSystemSettings } from '@/features/media-library/permissions';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useSession } from '@/hooks/useSession';
import { colors, radii, typography } from '@/theme';
import { formatCount } from '@/utils/format';

export default function SwipeScreen() {
  const session = useSession();
  const reduceMotion = useReducedMotion();
  const stackRef = useRef<SwipeStackHandle>(null);
  const [albumOpen, setAlbumOpen] = useState(false);

  useEffect(() => {
    if (session.status !== 'complete') {
      return;
    }
    const timer = setTimeout(() => {
      router.replace('/complete');
    }, 280);
    return () => clearTimeout(timer);
  }, [session.status]);

  const openPreview = () => {
    if (!session.currentPhoto) {
      return;
    }
    session.setPreviewPhoto(session.currentPhoto);
    router.push('/preview');
  };

  if (session.status === 'permission-denied') {
    return (
      <Screen>
        <AppHeader />
        <EmptyState
          icon={<Lock color={colors.electricBlue} size={32} strokeWidth={2.4} />}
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
      <Screen>
        <AppHeader />
        <EmptyState
          icon={<ImageOff color={colors.vibrantCoral} size={32} strokeWidth={2.4} />}
          title="We couldn't load this album."
          subtitle={session.error ?? 'Give it another try in a moment.'}
          actionLabel="Try again"
          onAction={session.retryLoad}
        />
      </Screen>
    );
  }

  if (session.status === 'empty') {
    return (
      <Screen>
        <AppHeader />
        <EmptyState
          icon={<Sparkles color={colors.electricBlue} size={32} strokeWidth={2.4} />}
          title="No photos here yet."
          subtitle={
            session.selectedCollection?.kind === 'screenshots'
              ? 'No screenshots in this library.'
              : 'Looks like this album is empty. Try another one.'
          }
          actionLabel="Choose another album"
          onAction={() => setAlbumOpen(true)}
        />
        <AlbumSelector
          collections={session.collections}
          selected={session.selectedCollection}
          visible={albumOpen}
          onOpen={() => setAlbumOpen(true)}
          onClose={() => setAlbumOpen(false)}
          onSelect={session.selectCollection}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppHeader
        right={
          session.pendingCount > 0 ? (
            <Pressable
              onPress={() => router.push('/review')}
              accessibilityRole="button"
              accessibilityLabel={`Review deletions, ${session.pendingCount} selected`}
              style={styles.trashBtn}
            >
              <Trash2 color={colors.vibrantCoral} size={20} strokeWidth={2.4} />
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{session.pendingCount}</Text>
              </View>
            </Pressable>
          ) : null
        }
      />
      <View style={styles.intro}>
        <Text style={styles.headline}>Let's clean up!</Text>
        <Text style={styles.subtitle}>Goodbye clutter, hello memories.</Text>
      </View>
      <ProgressIndicator
        reviewed={session.progress.reviewed}
        total={session.progress.total}
        reduceMotion={reduceMotion}
      />
      <AlbumChip
        title={session.selectedCollection?.title ?? 'All Photos'}
        onPress={() => setAlbumOpen(true)}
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
            incomingFrom={session.lastIncoming}
            reduceMotion={reduceMotion}
            disabled={!session.currentPhoto}
            onCommit={session.decide}
            onPreview={openPreview}
          />
        )}
        <MilestoneToast message={session.milestone} />
      </View>
      <SwipeActions
        onDelete={() => stackRef.current?.swipe('delete')}
        onKeep={() => stackRef.current?.swipe('keep')}
        onUndo={() => {
          session.undo();
        }}
        canUndo={session.canUndo}
        disabled={!session.currentPhoto}
      />
      {session.pendingCount > 0 ? (
        <Pressable
          onPress={() => router.push('/review')}
          accessibilityRole="button"
          accessibilityLabel={`Review deletions, ${session.pendingCount} selected`}
          style={styles.reviewCta}
        >
          <Text style={styles.reviewText}>Review deletions ({formatCount(session.pendingCount)})</Text>
        </Pressable>
      ) : (
        <View style={styles.reviewSpacer} />
      )}
      <AlbumSelector
        collections={session.collections}
        selected={session.selectedCollection}
        visible={albumOpen}
        onOpen={() => setAlbumOpen(true)}
        onClose={() => setAlbumOpen(false)}
        onSelect={session.selectCollection}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: {
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  headline: {
    ...typography.title,
  },
  subtitle: {
    ...typography.body,
    marginTop: 2,
  },
  stack: {
    flex: 1,
    position: 'relative',
  },
  skeleton: {
    flex: 1,
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 8,
  },
  trashBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.pureWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.vibrantCoral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    ...typography.caption,
    color: colors.pureWhite,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  reviewCta: {
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: '#FFE3E3',
  },
  reviewText: {
    ...typography.bodyStrong,
    color: colors.coralDark,
    fontSize: 14,
  },
  reviewSpacer: {
    height: 42,
  },
});
