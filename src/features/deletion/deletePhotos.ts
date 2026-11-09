import * as MediaLibrary from 'expo-media-library/legacy';

import { assetStillExists } from '@/services/photoService';
import type { DeleteOutcome } from '@/types';

function isCancelError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('cancel') ||
    message.includes('user denied') ||
    message.includes('not allowed') ||
    message.includes('undele')
  );
}

async function reconcile(ids: string[]): Promise<{ deletedIds: string[]; remainingIds: string[] }> {
  const deletedIds: string[] = [];
  const remainingIds: string[] = [];

  await Promise.all(
    ids.map(async (id) => {
      const exists = await assetStillExists(id);
      if (exists) {
        remainingIds.push(id);
      } else {
        deletedIds.push(id);
      }
    }),
  );

  return { deletedIds, remainingIds };
}

export async function deletePhotos(assetIds: string[]): Promise<DeleteOutcome> {
  const uniqueIds = [...new Set(assetIds)];
  if (uniqueIds.length === 0) {
    return { status: 'success', deletedIds: [] };
  }

  try {
    const deleted = await MediaLibrary.deleteAssetsAsync(uniqueIds);
    const { deletedIds, remainingIds } = await reconcile(uniqueIds);

    if (remainingIds.length === 0) {
      return { status: 'success', deletedIds };
    }

    if (deletedIds.length === 0) {
      return deleted
        ? {
            status: 'failed',
            message: "We couldn't delete these photos. They may still be in your library.",
            remainingIds,
          }
        : { status: 'cancelled' };
    }

    return { status: 'partial', deletedIds, remainingIds };
  } catch (error) {
    if (isCancelError(error)) {
      return { status: 'cancelled' };
    }

    const { deletedIds, remainingIds } = await reconcile(uniqueIds);
    if (deletedIds.length > 0 && remainingIds.length > 0) {
      return { status: 'partial', deletedIds, remainingIds };
    }

    if (deletedIds.length > 0) {
      return { status: 'success', deletedIds };
    }

    return {
      status: 'failed',
      message: "We couldn't delete these photos. Please try again.",
      remainingIds: uniqueIds,
    };
  }
}
