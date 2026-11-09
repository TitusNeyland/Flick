import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, radii, shadows, typography } from '@/theme';
import type { PhotoAsset } from '@/types';
import { formatCaptureDate } from '@/utils/format';

import { LibraryImage } from './LibraryImage';

export function PhotoCard({ photo, priority = 'high' }: { photo: PhotoAsset; priority?: 'low' | 'normal' | 'high' }) {
  const date = formatCaptureDate(photo.creationTime);

  return (
    <View style={[styles.card, shadows.card]}>
      <View style={styles.letterbox}>
        <LibraryImage
          photo={photo}
          contentFit="contain"
          priority={priority}
          accessibilityLabel={date ? `Photo from ${date}` : 'Photo'}
        />
      </View>
      {date ? (
        <LinearGradient colors={['transparent', 'rgba(20,20,20,0.62)']} style={styles.dateWrap}>
          <Text style={styles.date}>{date}</Text>
        </LinearGradient>
      ) : null}
    </View>
  );
}

export function PhotoCardSkeleton() {
  return (
    <View style={[styles.card, styles.skeleton, shadows.card]} accessibilityLabel="Loading photo" />
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.letterbox,
  },
  letterbox: {
    flex: 1,
    backgroundColor: colors.letterbox,
  },
  skeleton: {
    backgroundColor: colors.creamDark,
  },
  dateWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 28,
  },
  date: {
    ...typography.caption,
    color: colors.pureWhite,
    fontVariant: ['tabular-nums'],
  },
});
