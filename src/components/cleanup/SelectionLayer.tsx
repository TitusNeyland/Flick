import { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';

import { partitionForDeletion } from '@/domain/selection';
import type { MediaAsset } from '@/domain/types';
import { useCleanupActions } from '@/features/cleanup/hooks';
import type { Selection } from '@/features/cleanup/useSelection';
import { useLibrary } from '@/features/library/LibraryProvider';
import { countLabel } from '@/utils/format';

import { BatchActionBar } from '../ui/BatchActionBar';
import { CollectionPickerSheet } from '../ui/CollectionPickerSheet';
import type { ToastMessage } from '../ui/Toast';

interface SelectionLayerProps {
  selection: Selection;
  sourceTitle: string;
  showToast: (message: ToastMessage) => void;
  /** Hide actions that make no sense on a given screen. */
  hide?: ('delete' | 'keep' | 'protect' | 'collect')[];
}

export function SelectionLayer({ selection, sourceTitle, showToast, hide = [] }: SelectionLayerProps) {
  const library = useLibrary();
  const actions = useCleanupActions(sourceTitle);
  const [collecting, setCollecting] = useState<string[] | null>(null);

  if (!selection.selecting) {
    return null;
  }

  const selectedAssets = (): MediaAsset[] =>
    [...selection.selected]
      .map((id) => library.assetsById.get(id))
      .filter((asset): asset is MediaAsset => Boolean(asset));

  const markDelete = (assets: MediaAsset[]) => {
    actions.markForDeletion(assets);
    selection.finish();
    showToast({
      text: `${countLabel(assets.length, 'item')} added to your deletion review`,
      actionLabel: 'Review',
      onAction: () => router.push('/review'),
    });
  };

  const onDelete = () => {
    const assets = selectedAssets();
    const { deletable, protectedBlocked } = partitionForDeletion(
      assets.map((asset) => asset.id),
      library.protectedIds,
      false,
    );
    if (protectedBlocked.length === 0) {
      markDelete(assets);
      return;
    }
    const allowed = new Set(deletable);
    Alert.alert(
      `${countLabel(protectedBlocked.length, 'protected item')} selected`,
      'Protected memories are left out unless you choose to include them.',
      [
        { text: 'Cancel', style: 'cancel' },
        ...(deletable.length > 0
          ? [{ text: 'Leave them out', onPress: () => markDelete(assets.filter((asset) => allowed.has(asset.id))) }]
          : []),
        { text: 'Include them', style: 'destructive' as const, onPress: () => markDelete(assets) },
      ],
    );
  };

  return (
    <>
      <BatchActionBar
        count={selection.selected.size}
        totalEligible={selection.eligibleCount}
        onSelectAll={() => selection.selectAll('delete')}
        onClear={selection.finish}
        onDelete={hide.includes('delete') ? undefined : onDelete}
        onKeep={
          hide.includes('keep')
            ? undefined
            : () => {
                const assets = selectedAssets();
                actions.keep(assets);
                selection.finish();
                showToast({ text: `Kept ${countLabel(assets.length, 'item')}` });
              }
        }
        onProtect={
          hide.includes('protect')
            ? undefined
            : () => {
                const ids = [...selection.selected];
                void library.protect(ids).then(() => {
                  selection.finish();
                  showToast({ text: `Protected ${countLabel(ids.length, 'item')}` });
                });
              }
        }
        onCollect={hide.includes('collect') ? undefined : () => setCollecting([...selection.selected])}
      />
      <CollectionPickerSheet
        visible={collecting != null}
        assetIds={collecting ?? []}
        onClose={() => setCollecting(null)}
        onDone={(name) => {
          selection.finish();
          showToast({ text: `Added to ${name}` });
        }}
      />
    </>
  );
}
