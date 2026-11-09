import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Image, type ImageContentFit } from 'expo-image';

import { useDisplayUri } from '@/hooks/useDisplayUri';
import { colors } from '@/theme';
import type { PhotoAsset } from '@/types';

interface LibraryImageProps {
  photo: PhotoAsset;
  contentFit?: ImageContentFit;
  accessibilityLabel?: string;
  priority?: 'low' | 'normal' | 'high';
}

export function LibraryImage({
  photo,
  contentFit = 'contain',
  accessibilityLabel,
  priority = 'normal',
}: LibraryImageProps) {
  const { uri, loading } = useDisplayUri(photo);

  return (
    <View style={styles.fill}>
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.image}
          contentFit={contentFit}
          cachePolicy="memory-disk"
          recyclingKey={photo.id}
          priority={priority}
          transition={120}
          accessibilityLabel={accessibilityLabel}
        />
      ) : null}
      {loading && !uri ? (
        <View style={styles.loading} accessibilityLabel="Loading photo">
          <ActivityIndicator color={colors.electricBlue} />
        </View>
      ) : null}
    </View>
  );
}

const overlay = {
  position: 'absolute' as const,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  image: {
    ...overlay,
  },
  loading: {
    ...overlay,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.creamDark,
  },
});
