import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { useProtectedIds } from '@/features/library/LibraryProvider';
import { colors, font, s, shadows } from '@/theme';
import type { PhotoAsset } from '@/types';
import { formatCaptureDate, formatDuration } from '@/utils/format';

import { LibraryImage } from './LibraryImage';
import { Icon } from './ui/Icon';

interface PhotoCardProps {
  photo: PhotoAsset;
  priority?: 'low' | 'normal' | 'high';
  /** The card peeking out behind the current one: image only, no labels. */
  bare?: boolean;
}

/**
 * Memoised and subscribed only to the protected-id set, so scan progress and swipe counters
 * elsewhere in the app never re-render the card under the user's finger.
 */
export const PhotoCard = memo(function PhotoCard({ photo, priority = 'high', bare = false }: PhotoCardProps) {
  const protectedIds = useProtectedIds();
  const date = formatCaptureDate(photo.creationTime);
  const isVideo = photo.mediaType === 'video';
  const isProtected = protectedIds.has(photo.id);

  return (
    <View style={[styles.shadow, !bare && shadows.card]}>
      <View style={[styles.card, !bare && styles.letterbox]}>
        <LibraryImage
          photo={photo}
          // The card you are deciding on shows the whole photo; only the peeking card is cropped.
          contentFit={bare ? 'cover' : 'contain'}
          priority={priority}
          accessibilityLabel={`${isVideo ? 'Video' : 'Photo'}${date ? ` from ${date}` : ''}`}
        />
        {bare ? null : (
          <>
            {isProtected || isVideo ? (
              <View style={styles.badges}>
                {isProtected ? (
                  <View style={[styles.badge, styles.protected]}>
                    <Icon name="shield" size={13} color={colors.keeperInk} />
                    <Text style={[styles.badgeText, styles.protectedText]}>Protected</Text>
                  </View>
                ) : null}
                {isVideo ? (
                  <View style={styles.badge}>
                    <Play color={colors.white} size={s(10)} fill={colors.white} strokeWidth={0} />
                    <Text style={styles.badgeText}>{formatDuration(photo.duration ?? 0)}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            <View style={styles.expand}>
              <Icon name="arrowUpRight" size={16} color={colors.white} />
            </View>
            {date ? (
              <View style={styles.date}>
                <Text style={styles.dateText}>{date.toUpperCase()}</Text>
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
});

export function PhotoCardSkeleton() {
  return <View style={[styles.shadow, styles.skeleton]} accessibilityLabel="Loading photo" />;
}

const RADIUS = s(18);

const styles = StyleSheet.create({
  shadow: {
    flex: 1,
    borderRadius: RADIUS,
    backgroundColor: colors.nextCard,
  },
  card: {
    flex: 1,
    borderRadius: RADIUS,
    overflow: 'hidden',
    backgroundColor: colors.nextCard,
  },
  letterbox: {
    backgroundColor: colors.letterbox,
  },
  skeleton: {
    backgroundColor: colors.creamDark,
  },
  badges: {
    position: 'absolute',
    top: s(12),
    left: s(11),
    flexDirection: 'row',
    gap: s(6),
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    paddingHorizontal: s(9),
    paddingVertical: s(7),
    borderRadius: s(9),
    backgroundColor: 'rgba(0,0,0,0.53)',
  },
  protected: {
    backgroundColor: colors.lime,
  },
  badgeText: {
    ...font(10, 'bold', { lineHeight: 12, color: colors.white }),
    fontVariant: ['tabular-nums'],
  },
  protectedText: {
    color: colors.keeperInk,
  },
  expand: {
    position: 'absolute',
    right: s(11),
    top: s(12),
    padding: s(6),
    borderRadius: s(9),
    backgroundColor: 'rgba(0,0,0,0.53)',
  },
  date: {
    position: 'absolute',
    left: s(14),
    bottom: s(16),
    paddingVertical: s(7),
    paddingHorizontal: s(9),
    borderRadius: s(7),
    backgroundColor: 'rgba(26,26,26,0.44)',
  },
  dateText: {
    ...font(10, 'semibold', { letterSpacing: 0.5, lineHeight: 12, color: colors.white }),
    fontVariant: ['tabular-nums'],
  },
});
