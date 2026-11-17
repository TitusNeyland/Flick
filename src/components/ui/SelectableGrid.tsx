import { useCallback, useRef, type ReactElement } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { PhotoAsset } from '@/types';

import { Thumb } from './Thumb';

interface SelectableGridProps<T extends PhotoAsset> {
  items: T[];
  selected: ReadonlySet<string>;
  selecting: boolean;
  protectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onStartSelecting: (id: string) => void;
  onOpen: (item: T) => void;
  /** Long-press outside selection mode. Defaults to starting a selection with that item. */
  onLongPress?: (item: T) => void;
  labelFor?: (item: T) => string | undefined;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  columns?: number;
  bottomInset?: number;
}

const GAP = 6;
const PAD = 20;

export function SelectableGrid<T extends PhotoAsset>({
  items,
  selected,
  selecting,
  protectedIds,
  onToggle,
  onStartSelecting,
  onOpen,
  onLongPress,
  labelFor,
  header,
  empty,
  columns = 3,
  bottomInset = 140,
}: SelectableGridProps<T>) {
  const { width } = useWindowDimensions();
  const size = Math.floor((width - PAD * 2 - GAP * (columns - 1)) / columns);

  // Latest props live in a ref so the id-based handlers never change identity. That keeps
  // every Thumb memoised: toggling one item re-renders one item, not the whole grid.
  const latest = useRef({ items, selecting, onToggle, onStartSelecting, onOpen, onLongPress });
  latest.current = { items, selecting, onToggle, onStartSelecting, onOpen, onLongPress };
  const byId = useRef(new Map<string, T>());
  byId.current = new Map(items.map((item) => [item.id, item]));

  const pressId = useCallback((id: string) => {
    const { selecting: isSelecting, onToggle: toggle, onOpen: open } = latest.current;
    if (isSelecting) {
      toggle(id);
      return;
    }
    const item = byId.current.get(id);
    if (item) {
      open(item);
    }
  }, []);

  const longPressId = useCallback((id: string) => {
    const { selecting: isSelecting, onStartSelecting: start, onLongPress: longPress } = latest.current;
    if (isSelecting) {
      return;
    }
    const item = byId.current.get(id);
    if (longPress && item) {
      longPress(item);
    } else {
      start(id);
    }
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: T }) => (
      <Thumb
        asset={item}
        size={size}
        selectable={selecting}
        selected={selected.has(item.id)}
        isProtected={protectedIds.has(item.id)}
        label={labelFor?.(item)}
        onPressId={pressId}
        onLongPressId={longPressId}
      />
    ),
    [labelFor, longPressId, pressId, protectedIds, selected, selecting, size],
  );

  return (
    <FlatList
      data={items}
      numColumns={columns}
      key={`grid-${columns}`}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={header ?? undefined}
      ListEmptyComponent={empty ?? undefined}
      columnWrapperStyle={items.length > 0 ? styles.row : undefined}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      ItemSeparatorComponent={Separator}
      initialNumToRender={24}
      maxToRenderPerBatch={24}
      windowSize={9}
      removeClippedSubviews
      showsVerticalScrollIndicator={false}
      extraData={selected}
    />
  );
}

function keyExtractor(item: PhotoAsset): string {
  return item.id;
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  row: {
    gap: GAP,
    paddingHorizontal: PAD,
  },
  separator: {
    height: GAP,
  },
});
