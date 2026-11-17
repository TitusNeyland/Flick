import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AnimatedButton } from '@/components/AnimatedButton';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SelectableGrid } from '@/components/ui/SelectableGrid';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, typography } from '@/theme';
import { countLabel } from '@/utils/format';

const NONE: ReadonlySet<string> = new Set();
type Filter = 'recent' | 'favorites' | 'videos';

export default function AddToCollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useLibrary();
  const actions = useCleanupActions('Collection');
  const collection = library.collections.find((item) => item.id === id);
  const [filter, setFilter] = useState<Filter>('recent');
  const [busy, setBusy] = useState(false);

  const existing = useMemo(() => new Set(collection?.assetIds ?? []), [collection?.assetIds]);
  const items = useMemo(() => {
    const list = library.assets.filter((asset: MediaAsset) => {
      if (existing.has(asset.id)) {
        return false;
      }
      if (filter === 'favorites') {
        return asset.isFavorite;
      }
      if (filter === 'videos') {
        return asset.mediaType === 'video';
      }
      return true;
    });
    return list.sort((a, b) => b.creationTime - a.creationTime);
  }, [existing, filter, library.assets]);
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, NONE);
  const { start } = selection;

  useEffect(() => {
    start();
  }, [start]);

  if (!collection) {
    return null;
  }

  const count = selection.selected.size;

  return (
    <Screen edges={['top']}>
      <SelectableGrid
        items={items}
        selected={selection.selected}
        selecting
        protectedIds={library.protectedIds}
        onToggle={selection.toggle}
        onStartSelecting={selection.toggle}
        onOpen={actions.openPreview}
        header={
          <View>
            <ScreenHeader title={`Add to ${collection.name}`} subtitle="Tap to select. Nothing is moved or copied." />
            <SegmentedControl<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'recent', label: 'Recent' },
                { value: 'favorites', label: 'Favorites' },
                { value: 'videos', label: 'Videos' },
              ]}
            />
            <View style={styles.spacer} />
          </View>
        }
        empty={<Text style={styles.empty}>Nothing to add here.</Text>}
      />
      <View style={styles.footer}>
        <AnimatedButton
          label={count ? `Add ${countLabel(count, 'item')}` : 'Select items to add'}
          disabled={count === 0 || busy}
          onPress={() => {
            setBusy(true);
            void library
              .addToCollection(collection.id, [...selection.selected])
              .then(() => router.back())
              .finally(() => setBusy(false));
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  spacer: {
    height: 14,
  },
  empty: {
    ...typography.body,
    textAlign: 'center',
    paddingTop: 60,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 30,
    backgroundColor: colors.cream,
  },
});
