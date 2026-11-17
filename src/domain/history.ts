import type {
  CleanupHistoryEntry,
  DeletionResult,
  MediaAsset,
  SessionActivity,
} from './types';

/** Keeper Studio only needs the recent keepers; older ones are still in the library anyway. */
export const MAX_KEPT_IDS = 600;

export function emptyActivity(now: number): SessionActivity {
  return { startedAt: now, reviewed: 0, kept: 0, markedForDeletion: 0, sourceTitles: [], keptIds: [] };
}

/**
 * Records what the OS actually removed. Sizes come only from measured index rows, and any
 * deleted item without a measurement is counted in `unsized` instead of being estimated.
 */
export function buildHistoryEntry(params: {
  id: string;
  now: number;
  activity: SessionActivity;
  selectedCount: number;
  result: DeletionResult;
  assetsById: ReadonlyMap<string, MediaAsset>;
}): CleanupHistoryEntry {
  const { result, assetsById } = params;
  let bytesRemoved = 0;
  let unsized = 0;
  for (const id of result.deletedIds) {
    const asset = assetsById.get(id);
    if (asset?.fileSize == null) {
      unsized += 1;
    } else {
      bytesRemoved += asset.fileSize + (asset.pairedVideoSize ?? 0);
    }
  }

  return {
    id: params.id,
    createdAt: params.now,
    startedAt: params.activity.startedAt,
    sources: params.activity.sourceTitles,
    reviewed: params.activity.reviewed,
    kept: params.activity.kept,
    selected: params.selectedCount,
    deleted: result.deletedIds.length,
    failed: result.remainingIds.length,
    bytesRemoved,
    unsized,
    status: result.status,
    deletedIds: result.deletedIds,
  };
}

/** Splits an attempted batch into what is gone and what is still in the library. */
export async function reconcileDeletion(
  ids: readonly string[],
  stillExists: (id: string) => Promise<boolean>,
): Promise<{ deletedIds: string[]; remainingIds: string[] }> {
  const unique = [...new Set(ids)];
  const flags = await Promise.all(unique.map((id) => stillExists(id)));
  const deletedIds: string[] = [];
  const remainingIds: string[] = [];
  unique.forEach((id, index) => {
    if (flags[index]) {
      remainingIds.push(id);
    } else {
      deletedIds.push(id);
    }
  });
  return { deletedIds, remainingIds };
}

/** Index rows whose assets were not seen in a complete library scan have been removed. */
export function findRemovedAssets(
  indexedIds: Iterable<string>,
  seenIds: ReadonlySet<string>,
): string[] {
  const removed: string[] = [];
  for (const id of indexedIds) {
    if (!seenIds.has(id)) {
      removed.push(id);
    }
  }
  return removed;
}
