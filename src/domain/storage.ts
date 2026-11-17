import type { CleanupHistoryEntry, MediaAsset } from './types';

export interface SizeTotal {
  count: number;
  /** Sum of measured sizes only. */
  bytes: number;
  /** Items in this bucket whose size is unknown. */
  unsized: number;
}

export type StorageCategory = 'photos' | 'videos' | 'screenshots' | 'screenRecordings' | 'livePhotoMotion';

export interface StorageSummary {
  photoCount: number;
  videoCount: number;
  total: SizeTotal;
  categories: Record<StorageCategory, SizeTotal>;
  pending: SizeTotal;
  removed: { count: number; bytes: number; unsized: number; batches: number };
}

function emptyTotal(): SizeTotal {
  return { count: 0, bytes: 0, unsized: 0 };
}

function add(total: SizeTotal, bytes: number | null): void {
  total.count += 1;
  if (bytes == null) {
    total.unsized += 1;
  } else {
    total.bytes += bytes;
  }
}

/**
 * Every figure here is measured from the media index or the cleanup history. Live Photo motion
 * is reported as its own category so a still photo's size is not inflated by its video.
 */
export function summarizeStorage(
  assets: readonly MediaAsset[],
  pendingIds: readonly string[],
  history: readonly CleanupHistoryEntry[],
): StorageSummary {
  const categories: Record<StorageCategory, SizeTotal> = {
    photos: emptyTotal(),
    videos: emptyTotal(),
    screenshots: emptyTotal(),
    screenRecordings: emptyTotal(),
    livePhotoMotion: emptyTotal(),
  };
  const total = emptyTotal();
  let photoCount = 0;
  let videoCount = 0;
  const byId = new Map<string, MediaAsset>();

  for (const asset of assets) {
    byId.set(asset.id, asset);
    const combined =
      asset.fileSize == null ? null : asset.fileSize + (asset.pairedVideoSize ?? 0);
    add(total, combined);

    if (asset.mediaType === 'video') {
      videoCount += 1;
      add(asset.isScreenRecording ? categories.screenRecordings : categories.videos, asset.fileSize);
    } else {
      photoCount += 1;
      add(asset.isScreenshot ? categories.screenshots : categories.photos, asset.fileSize);
      if (asset.pairedVideoSize != null && asset.pairedVideoSize > 0) {
        add(categories.livePhotoMotion, asset.pairedVideoSize);
      }
    }
  }

  const pending = emptyTotal();
  for (const id of new Set(pendingIds)) {
    const asset = byId.get(id);
    if (!asset) {
      continue;
    }
    add(pending, asset.fileSize == null ? null : asset.fileSize + (asset.pairedVideoSize ?? 0));
  }

  const removed = { count: 0, bytes: 0, unsized: 0, batches: 0 };
  for (const entry of history) {
    removed.count += entry.deleted;
    removed.bytes += entry.bytesRemoved;
    removed.unsized += entry.unsized;
    if (entry.deleted > 0) {
      removed.batches += 1;
    }
  }

  return { photoCount, videoCount, total, categories, pending, removed };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = value >= 100 || unit < 2 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}
