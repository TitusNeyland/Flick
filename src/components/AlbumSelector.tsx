import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';

import { colors, radii, typography } from '@/theme';
import type { PhotoCollection } from '@/types';
import { formatCount } from '@/utils/format';

import { BottomSheet } from './BottomSheet';

interface AlbumSelectorProps {
  collections: PhotoCollection[];
  selected: PhotoCollection | null;
  visible: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (collectionId: string) => void;
}

export function AlbumChip({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Filter: ${title}`}
      style={styles.chip}
    >
      <Text style={styles.chipText} numberOfLines={1}>
        {title}
      </Text>
      <ChevronDown color={colors.darkCharcoal} size={16} strokeWidth={2.4} />
    </Pressable>
  );
}

export function AlbumSelector({
  collections,
  selected,
  visible,
  onClose,
  onSelect,
}: AlbumSelectorProps) {
  return (
    <BottomSheet visible={visible} title="Choose photos" onClose={onClose}>
      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {collections.map((collection) => {
          const active = collection.id === selected?.id;
          return (
            <Pressable
              key={collection.id}
              onPress={() => {
                onSelect(collection.id);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${collection.title}${collection.assetCount != null ? `, ${collection.assetCount} photos` : ''}`}
              style={[styles.row, active && styles.rowActive]}
            >
              <View style={styles.copy}>
                <Text style={styles.name}>{collection.title}</Text>
                {collection.assetCount != null ? (
                  <Text style={styles.count}>{formatCount(collection.assetCount)} photos</Text>
                ) : null}
              </View>
              {active ? <Check color={colors.electricBlue} size={20} strokeWidth={2.6} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    marginLeft: 20,
    marginTop: 10,
    backgroundColor: colors.pureWhite,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chipText: {
    ...typography.bodyStrong,
    fontSize: 14,
    maxWidth: 180,
  },
  list: {
    marginBottom: 8,
  },
  row: {
    minHeight: 64,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    backgroundColor: colors.warmCream,
  },
  rowActive: {
    backgroundColor: '#E7ECFF',
  },
  copy: {
    flex: 1,
    paddingRight: 12,
  },
  name: {
    ...typography.bodyStrong,
  },
  count: {
    ...typography.caption,
    marginTop: 2,
  },
});
