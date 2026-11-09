import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { X } from 'lucide-react-native';

import { colors, radii } from '@/theme';
import type { PhotoAsset } from '@/types';

import { LibraryImage } from './LibraryImage';

interface PhotoGridProps {
  photos: PhotoAsset[];
  onPreview: (photo: PhotoAsset) => void;
  onRemove: (assetId: string) => void;
}

const GAP = 8;
const COLUMNS = 3;
const PAD = 20;

export function PhotoGrid({ photos, onPreview, onRemove }: PhotoGridProps) {
  const { width } = useWindowDimensions();
  const size = (width - PAD * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  return (
    <FlatList
      data={photos}
      numColumns={COLUMNS}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      columnWrapperStyle={styles.row}
      showsVerticalScrollIndicator={false}
      initialNumToRender={18}
      windowSize={7}
      removeClippedSubviews
      renderItem={({ item }) => (
        <View style={[styles.cell, { width: size, height: size }]}>
          <Pressable
            onPress={() => onPreview(item)}
            accessibilityRole="imagebutton"
            accessibilityLabel="Preview photo"
            style={styles.thumbWrap}
          >
            <LibraryImage photo={item} contentFit="cover" />
          </Pressable>
          <Pressable
            onPress={() => onRemove(item.id)}
            accessibilityRole="button"
            accessibilityLabel="Keep this photo instead"
            hitSlop={8}
            style={styles.remove}
          >
            <X color={colors.darkCharcoal} size={14} strokeWidth={2.8} />
          </Pressable>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: PAD,
    paddingBottom: 140,
  },
  row: {
    gap: GAP,
    marginBottom: GAP,
  },
  cell: {},
  thumbWrap: {
    flex: 1,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.creamDark,
  },
  remove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.pureWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
