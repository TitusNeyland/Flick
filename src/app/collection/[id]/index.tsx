import { useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FolderOpen, Layers, MoreHorizontal, Plus } from 'lucide-react-native';

import { AnimatedButton } from '@/components/AnimatedButton';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SelectableGrid } from '@/components/ui/SelectableGrid';
import { TextPromptSheet } from '@/components/ui/TextPromptSheet';
import { useToast } from '@/components/ui/Toast';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions, useSessionLauncher } from '@/features/cleanup/hooks';
import { useSelection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, radii, typography } from '@/theme';
import { countLabel } from '@/utils/format';

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useLibrary();
  const collection = library.collections.find((item) => item.id === id);
  const actions = useCleanupActions(collection?.name ?? 'Collection');
  const { launchAssets } = useSessionLauncher();
  const { toast, showToast } = useToast(110);
  const [renaming, setRenaming] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const items = useMemo(
    () =>
      (collection?.assetIds ?? [])
        .map((assetId) => library.assetsById.get(assetId))
        .filter((asset): asset is MediaAsset => Boolean(asset))
        .sort((a, b) => b.creationTime - a.creationTime),
    [collection?.assetIds, library.assetsById],
  );
  const ids = useMemo(() => items.map((item) => item.id), [items]);
  const selection = useSelection(ids, library.protectedIds);

  if (!collection) {
    return (
      <Screen>
        <ScreenHeader title="" />
        <EmptyState
          icon={<FolderOpen color={colors.blue} size={32} strokeWidth={2.4} />}
          title="This collection is gone."
          subtitle="It may have been deleted."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const sync = async () => {
    setSyncing(true);
    try {
      const result = await library.syncCollectionToPhotos(collection.id);
      showToast({
        text:
          result.added > 0
            ? `Added ${countLabel(result.added, 'item')} to the "${result.albumTitle}" album in Photos`
            : `"${result.albumTitle}" in Photos is already up to date`,
      });
    } catch (error) {
      Alert.alert("Couldn't sync to Photos", error instanceof Error ? error.message : 'Try again in a moment.');
    } finally {
      setSyncing(false);
    }
  };

  const confirmSync = () => {
    Alert.alert(
      collection.syncedAlbumId ? 'Update Photos album?' : 'Create a Photos album?',
      `Flick will ${collection.syncedAlbumId ? 'add new items to' : 'create'} an album called "${collection.name}" in your Photos app. Your photos are not copied or moved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: collection.syncedAlbumId ? 'Update' : 'Create album', onPress: () => void sync() },
      ],
    );
  };

  const confirmDeleteCollection = () => {
    Alert.alert(
      `Delete "${collection.name}"?`,
      'Only the collection is removed from Flick. Your photos, and any album already synced to Photos, stay.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete collection',
          style: 'destructive',
          onPress: () => {
            void library.deleteCollection(collection.id).then(() => router.back());
          },
        },
      ],
    );
  };

  const openMenu = () => {
    const options = [
      'Rename',
      collection.syncedAlbumId ? 'Update Photos album' : 'Sync to Photos album',
      'Delete collection',
      'Cancel',
    ];
    const handle = (index: number) => {
      if (index === 0) {
        setRenaming(true);
      } else if (index === 1) {
        confirmSync();
      } else if (index === 2) {
        confirmDeleteCollection();
      }
    };
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, destructiveButtonIndex: 2, cancelButtonIndex: 3, title: collection.name },
        handle,
      );
    } else {
      Alert.alert(collection.name, undefined, [
        { text: options[0]!, onPress: () => handle(0) },
        { text: options[1]!, onPress: () => handle(1) },
        { text: options[2]!, style: 'destructive', onPress: () => handle(2) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const header = (
    <View>
      <ScreenHeader
        title={collection.name}
        subtitle={`${countLabel(items.length, 'item')}${collection.syncedAlbumId ? ' · Synced to Photos' : ''}`}
        right={
          <Pressable
            onPress={openMenu}
            accessibilityRole="button"
            accessibilityLabel="Collection options"
            hitSlop={8}
            style={styles.menu}
          >
            <MoreHorizontal color={colors.charcoal} size={20} strokeWidth={2.4} />
          </Pressable>
        }
      />
      <View style={styles.actions}>
        <Pressable
          onPress={() => router.push({ pathname: '/collection/[id]/add', params: { id: collection.id } })}
          accessibilityRole="button"
          style={styles.chip}
        >
          <Plus color={colors.blue} size={16} strokeWidth={2.6} />
          <Text style={styles.chipText}>Add photos</Text>
        </Pressable>
        {items.length > 1 ? (
          <Pressable
            onPress={() =>
              launchAssets({ id: `collection:${collection.id}`, title: collection.name, kind: 'collection', assets: items })
            }
            accessibilityRole="button"
            style={styles.chip}
          >
            <Layers color={colors.blue} size={16} strokeWidth={2.4} />
            <Text style={styles.chipText}>Swipe through</Text>
          </Pressable>
        ) : null}
        {syncing ? <Text style={styles.caption}>Syncing…</Text> : null}
      </View>
    </View>
  );

  const single = selection.selected.size === 1 ? [...selection.selected][0] : undefined;

  return (
    <Screen edges={['top']}>
      <SelectableGrid
        items={items}
        selected={selection.selected}
        selecting={selection.selecting}
        protectedIds={library.protectedIds}
        onToggle={selection.toggle}
        onStartSelecting={selection.start}
        onOpen={actions.openPreview}
        labelFor={(item) => (item.id === collection.coverAssetId ? 'Cover' : undefined)}
        header={header}
        empty={
          <View style={styles.empty}>
            <EmptyState
              icon={<FolderOpen color={colors.blue} size={32} strokeWidth={2.4} />}
              title="Nothing here yet."
              subtitle="Add photos here, or use Collect from a preview or any multi-select."
            />
          </View>
        }
      />
      {selection.selecting ? (
        <View style={styles.footer}>
          <View style={styles.footerRow}>
            <AnimatedButton
              label="Set as cover"
              variant="ghost"
              style={styles.footerButton}
              disabled={!single}
              onPress={() => {
                if (single) {
                  void library.setCollectionCover(collection.id, single).then(() => {
                    selection.finish();
                    showToast({ text: 'Cover updated' });
                  });
                }
              }}
            />
            <AnimatedButton
              label={selection.selected.size ? `Remove ${selection.selected.size}` : 'Remove'}
              variant="ghost"
              style={styles.footerButton}
              disabled={selection.selected.size === 0}
              onPress={() => {
                const selected = [...selection.selected];
                void library.removeFromCollection(collection.id, selected).then(() => {
                  selection.finish();
                  showToast({ text: `Removed ${countLabel(selected.length, 'item')} from ${collection.name}. Photos stay in your library.` });
                });
              }}
            />
          </View>
          <AnimatedButton label="Done" variant="ghost" onPress={selection.finish} />
        </View>
      ) : null}
      <TextPromptSheet
        visible={renaming}
        title="Rename collection"
        placeholder="Collection name"
        confirmLabel="Save"
        initialValue={collection.name}
        onClose={() => setRenaming(false)}
        onSubmit={(name) => library.renameCollection(collection.id, name)}
      />
      {toast}
    </Screen>
  );
}

const styles = StyleSheet.create({
  menu: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.blueTint,
  },
  chipText: {
    ...typography.captionStrong,
    color: colors.blue,
  },
  caption: {
    ...typography.caption,
  },
  empty: {
    paddingTop: 40,
    minHeight: 320,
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
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footerButton: {
    flex: 1,
    backgroundColor: colors.surface,
  },
});
