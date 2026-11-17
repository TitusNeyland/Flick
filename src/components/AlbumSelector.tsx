import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronDown, RotateCcw } from 'lucide-react-native';

import { colors, radii, typography } from '@/theme';
import type { PhotoCollection } from '@/types';
import { formatCount, pluralize } from '@/utils/format';

import { BottomSheet } from './BottomSheet';

interface AlbumSelectorProps {
  collections: PhotoCollection[];
  recent?: PhotoCollection[];
  selected: PhotoCollection | null;
  visible: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (collectionId: string) => void;
  /** Photos reviewed per source id; sources with progress get a Reset button. */
  reviewedCounts?: Readonly<Record<string, number>>;
  onReset?: (collection: PhotoCollection) => void;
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
      accessibilityLabel={`Reviewing ${title}. Change source`}
      style={styles.chip}
    >
      <Text style={styles.chipText} numberOfLines={1}>
        {title}
      </Text>
      <ChevronDown color={colors.charcoal} size={16} strokeWidth={2.4} />
    </Pressable>
  );
}

function itemNoun(collection: PhotoCollection, count: number): string {
  const types = collection.mediaTypes ?? ['photo'];
  if (types.length === 1 && types[0] === 'video') {
    return pluralize(count, 'video');
  }
  if (types.includes('video')) {
    return pluralize(count, 'item');
  }
  return pluralize(count, 'photo');
}

function Row({
  collection,
  active,
  reviewed,
  onPress,
  onReset,
}: {
  collection: PhotoCollection;
  active: boolean;
  reviewed: number;
  onPress: () => void;
  onReset?: () => void;
}) {
  const count = collection.assetCount;
  const done = count != null && count > 0 && reviewed >= count;
  const detail = [
    count != null ? `${formatCount(count)} ${itemNoun(collection, count)}` : null,
    reviewed > 0 ? (done ? 'all reviewed' : `${formatCount(reviewed)} reviewed`) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, active && styles.rowActive]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${collection.title}${detail ? `, ${detail}` : ''}`}
        style={styles.pick}
      >
        <View style={styles.copy}>
          <Text style={styles.name} numberOfLines={1}>
            {collection.title}
          </Text>
          {detail ? <Text style={styles.count}>{detail}</Text> : null}
        </View>
        {active ? <Check color={colors.blue} size={20} strokeWidth={2.6} /> : null}
      </Pressable>
      {onReset && reviewed > 0 ? (
        <Pressable
          onPress={onReset}
          accessibilityRole="button"
          accessibilityLabel={`Start ${collection.title} over`}
          hitSlop={8}
          style={({ pressed }) => [styles.reset, pressed && styles.resetPressed]}
        >
          <RotateCcw color={colors.blue} size={13} strokeWidth={2.5} />
          <Text style={styles.resetText}>Reset</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function AlbumSelector({
  collections,
  recent = [],
  selected,
  visible,
  onClose,
  onSelect,
  reviewedCounts = {},
  onReset,
}: AlbumSelectorProps) {
  const choose = (id: string) => {
    onSelect(id);
    onClose();
  };
  const resetFor = (collection: PhotoCollection) =>
    onReset
      ? () => {
          onClose();
          onReset(collection);
        }
      : undefined;

  return (
    <BottomSheet visible={visible} title="What should we review?" onClose={onClose}>
      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        {recent.length > 0 ? (
          <>
            <Text style={styles.section}>Recent sessions</Text>
            {recent.map((collection) => (
              <Row
                key={collection.id}
                collection={collection}
                active={collection.id === selected?.id}
                reviewed={reviewedCounts[collection.id] ?? 0}
                onPress={() => choose(collection.id)}
                onReset={resetFor(collection)}
              />
            ))}
            <Text style={styles.section}>Your library</Text>
          </>
        ) : null}
        {collections.map((collection) => (
          <Row
            key={collection.id}
            collection={collection}
            active={collection.id === selected?.id}
            reviewed={reviewedCounts[collection.id] ?? 0}
            onPress={() => choose(collection.id)}
            onReset={resetFor(collection)}
          />
        ))}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    marginLeft: 20,
    marginTop: 10,
    backgroundColor: colors.surface,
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
    maxWidth: 220,
  },
  list: {
    marginBottom: 8,
  },
  section: {
    ...typography.eyebrow,
    marginTop: 6,
    marginBottom: 8,
  },
  row: {
    minHeight: 64,
    borderRadius: radii.md,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
    backgroundColor: colors.cream,
  },
  rowActive: {
    backgroundColor: colors.blueTint,
  },
  pick: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 2,
  },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.pureWhite,
  },
  resetPressed: {
    opacity: 0.6,
  },
  resetText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.blue,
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
