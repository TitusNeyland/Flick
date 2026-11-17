import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FolderPlus, Plus } from 'lucide-react-native';

import { useLibrary } from '@/features/library/LibraryProvider';
import { colors, radii, typography } from '@/theme';
import { countLabel } from '@/utils/format';

import { AnimatedButton } from '../AnimatedButton';
import { BottomSheet } from '../BottomSheet';
import { Thumb } from './Thumb';

interface CollectionPickerSheetProps {
  visible: boolean;
  assetIds: string[];
  onClose: () => void;
  onDone?: (collectionName: string) => void;
}

export function CollectionPickerSheet({ visible, assetIds, onClose, onDone }: CollectionPickerSheetProps) {
  const library = useLibrary();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = (collectionName: string) => {
    setCreating(false);
    setName('');
    onClose();
    onDone?.(collectionName);
  };

  const addTo = async (id: string, collectionName: string) => {
    setBusy(true);
    try {
      await library.addToCollection(id, assetIds);
      finish(collectionName);
    } catch (error) {
      Alert.alert("Couldn't add to collection", error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      return;
    }
    setBusy(true);
    try {
      await library.createCollection(trimmed, assetIds);
      finish(trimmed);
    } catch (error) {
      Alert.alert("Couldn't create collection", error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} title={`Add ${countLabel(assetIds.length, 'item')} to…`} onClose={onClose}>
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {creating ? (
          <View style={styles.create}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Collection name"
              placeholderTextColor={colors.textTertiary}
              autoFocus
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={() => void create()}
              style={styles.input}
              accessibilityLabel="Collection name"
            />
            <AnimatedButton label="Create collection" onPress={() => void create()} disabled={busy || !name.trim()} />
          </View>
        ) : (
          <Pressable
            onPress={() => setCreating(true)}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="New collection"
          >
            <View style={[styles.cover, styles.newCover]}>
              <Plus color={colors.blue} size={22} strokeWidth={2.6} />
            </View>
            <Text style={styles.name}>New collection</Text>
          </Pressable>
        )}
        {library.collections.map((collection) => {
          const cover = collection.coverAssetId ? library.assetsById.get(collection.coverAssetId) : undefined;
          return (
            <Pressable
              key={collection.id}
              onPress={() => void addTo(collection.id, collection.name)}
              disabled={busy}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`Add to ${collection.name}`}
            >
              {cover ? (
                <Thumb asset={cover} size={48} radius={14} />
              ) : (
                <View style={styles.cover}>
                  <FolderPlus color={colors.textTertiary} size={20} />
                </View>
              )}
              <View style={styles.copy}>
                <Text style={styles.name}>{collection.name}</Text>
                <Text style={styles.count}>{countLabel(collection.assetIds.length, 'item')}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  cover: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newCover: {
    backgroundColor: colors.blueTint,
  },
  copy: {
    flex: 1,
  },
  name: {
    ...typography.bodyStrong,
  },
  count: {
    ...typography.caption,
  },
  create: {
    gap: 10,
    paddingBottom: 8,
  },
  input: {
    ...typography.bodyStrong,
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceSunken,
    paddingHorizontal: 16,
  },
});
