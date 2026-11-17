import { Platform } from 'react-native';
import * as MediaLibrary from 'expo-media-library/legacy';
import { AssetField, MediaSubtype, MediaType, Query } from 'expo-media-library';

import { albumItemsRepo, collectionsRepo, kvRepo, mediaRepo, type IndexedMediaInput } from '@/db/repositories';
import type { Db } from '@/db/types';
import type { CancelToken } from '@/domain/jobs';

const PAGE = 500;
const QUICK_PAGE = 200;

export const KV_LAST_COMPLETED = 'scan.lastCompletedAt';
export const KV_FIRST_COMPLETED = 'scan.firstCompletedAt';

function toIndexed(asset: MediaLibrary.Asset): IndexedMediaInput {
  const subtypes: string[] = asset.mediaSubtypes ?? [];
  return {
    id: asset.id,
    uri: asset.uri,
    mediaType: asset.mediaType === MediaLibrary.MediaType.video ? 'video' : 'photo',
    width: asset.width,
    height: asset.height,
    duration: asset.duration ?? 0,
    creationTime: asset.creationTime,
    modificationTime: asset.modificationTime,
    filename: asset.filename,
    subtypes,
    isScreenshot: subtypes.includes('screenshot'),
    isScreenRecording: subtypes.includes('screenRecording') ? true : undefined,
  };
}

async function pageAll(
  options: MediaLibrary.AssetsOptions,
  token: CancelToken,
  onPage: (assets: MediaLibrary.Asset[], totalCount: number) => Promise<boolean | void>,
): Promise<boolean> {
  let after: string | undefined;
  let hasNextPage = true;
  while (hasNextPage) {
    if (token.cancelled) {
      return false;
    }
    const page = await MediaLibrary.getAssetsAsync({ ...options, first: options.first ?? PAGE, after });
    const stop = await onPage(page.assets, page.totalCount);
    if (stop === true) {
      return true;
    }
    hasNextPage = page.hasNextPage && page.assets.length > 0;
    after = page.endCursor;
  }
  return true;
}

const ALL_MEDIA: MediaLibrary.AssetsOptions = {
  mediaType: [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video],
};

export async function albumAssetIds(album: MediaLibrary.Album | string, token: CancelToken): Promise<string[] | null> {
  const ids: string[] = [];
  const complete = await pageAll({ ...ALL_MEDIA, album }, token, async (assets) => {
    ids.push(...assets.map((asset) => asset.id));
  });
  return complete ? ids : null;
}

async function albumIdsByTitle(title: RegExp, token: CancelToken): Promise<string[] | null> {
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
  const album = albums.find((item) => title.test(item.title));
  return album ? albumAssetIds(album, token) : null;
}

/** iOS only: the new media-library query API understands the screen-recording subtype. */
async function screenRecordingIds(): Promise<string[] | null> {
  try {
    const rows = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.VIDEO)
      .contains(AssetField.MEDIA_SUBTYPES, MediaSubtype.SCREEN_RECORDING)
      .exeForMetadata();
    return rows.map((row) => row.id);
  } catch {
    return null;
  }
}

export interface MetadataScanResult {
  complete: boolean;
  indexed: number;
  removedIds: string[];
}

/** Favorites and screen recordings are flagged from their albums / subtypes after a full pass. */
async function refreshFlags(db: Db, token: CancelToken): Promise<void> {
  const favorites = await albumIdsByTitle(/^favou?rites?$/i, token);
  if (favorites) {
    await mediaRepo.setFlag(db, 'is_favorite', favorites, true);
  }

  if (Platform.OS === 'ios') {
    const recordings = await screenRecordingIds();
    if (recordings) {
      await mediaRepo.setFlag(db, 'is_screen_recording', recordings, true);
    }
  } else {
    const screenshots = await albumIdsByTitle(/^screenshots?$/i, token);
    if (screenshots) {
      await mediaRepo.setFlag(db, 'is_screenshot', screenshots, true);
    }
    const recordings = await albumIdsByTitle(/^screen ?record(ings|er)?$/i, token);
    if (recordings) {
      await mediaRepo.setFlag(db, 'is_screen_recording', recordings, true);
    }
  }
}

/**
 * Pages through every photo and video and upserts the media index. Only a *complete* pass may
 * delete rows, so a cancelled scan never mistakes unvisited assets for deleted ones.
 */
export async function scanLibraryMetadata(
  db: Db,
  token: CancelToken,
  onProgress: (done: number, total: number) => void,
): Promise<MetadataScanResult> {
  const scanId = Date.now();
  let indexed = 0;

  const complete = await pageAll(
    { ...ALL_MEDIA, sortBy: [[MediaLibrary.SortBy.creationTime, false]] },
    token,
    async (assets, totalCount) => {
      await mediaRepo.upsertMany(db, assets.map(toIndexed), scanId);
      indexed += assets.length;
      onProgress(indexed, Math.max(totalCount, indexed));
    },
  );

  if (!complete) {
    return { complete: false, indexed, removedIds: [] };
  }

  const removedIds = await mediaRepo.removeUnseen(db, scanId);
  if (removedIds.length > 0) {
    await collectionsRepo.pruneAssets(db, removedIds);
  }

  await refreshFlags(db, token);

  const now = String(Date.now());
  await kvRepo.set(db, KV_LAST_COMPLETED, now);
  if ((await kvRepo.get(db, KV_FIRST_COMPLETED)) == null) {
    await kvRepo.set(db, KV_FIRST_COMPLETED, now);
  }
  return { complete: true, indexed, removedIds };
}

export interface QuickScanResult {
  /** The library and the index agree on size after refreshing recent edits. */
  consistent: boolean;
  updated: number;
  libraryCount: number;
}

/**
 * The cheap pass used on every foreground: walks assets in modification order and stops at the
 * first one the index already knows unchanged, so a 50k library costs one or two pages. It
 * cannot see deletions, so it also compares counts; a mismatch asks for a full pass.
 */
export async function quickReconcile(db: Db, token: CancelToken): Promise<QuickScanResult> {
  const [knownMax, knownCount] = await Promise.all([mediaRepo.maxModificationTime(db), mediaRepo.count(db)]);
  const scanId = Date.now();
  let updated = 0;
  let libraryCount = knownCount;

  await pageAll(
    { ...ALL_MEDIA, first: QUICK_PAGE, sortBy: [[MediaLibrary.SortBy.modificationTime, false]] },
    token,
    async (assets, totalCount) => {
      libraryCount = totalCount;
      const fresh = assets.filter((asset) => asset.modificationTime > knownMax);
      if (fresh.length > 0) {
        await mediaRepo.upsertMany(db, fresh.map(toIndexed), scanId);
        updated += fresh.length;
      }
      return fresh.length < assets.length;
    },
  );

  const count = await mediaRepo.count(db);
  return { consistent: count === libraryCount, updated, libraryCount };
}

/** Applies an incremental PhotoKit change event straight to the index, no rescan needed. */
export async function applyLibraryChanges(
  db: Db,
  event: MediaLibrary.MediaLibraryAssetsChangeEvent,
): Promise<{ changed: number; removedIds: string[] }> {
  const upserts = [...(event.insertedAssets ?? []), ...(event.updatedAssets ?? [])];
  if (upserts.length > 0) {
    await mediaRepo.upsertMany(db, upserts.map(toIndexed), Date.now());
  }
  const removedIds = (event.deletedAssets ?? []).map((asset) => asset.id);
  if (removedIds.length > 0) {
    await mediaRepo.removeMany(db, removedIds);
    await collectionsRepo.pruneAssets(db, removedIds);
  }
  return { changed: upserts.length, removedIds };
}

export interface AlbumSummary {
  id: string;
  title: string;
  assetCount: number;
}

/** User-created albums (no smart albums), largest first. */
export async function listUserAlbums(): Promise<AlbumSummary[]> {
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  return albums
    .filter((album) => album.assetCount > 0)
    .map((album) => ({ id: album.id, title: album.title, assetCount: album.assetCount }))
    .sort((a, b) => b.assetCount - a.assetCount);
}

/** Refreshes the stored memberships of the albums a Smart Keep Rule protects. */
export async function syncProtectedAlbums(
  db: Db,
  albumIds: readonly string[],
  token: CancelToken,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  await albumItemsRepo.dropAlbumsExcept(db, albumIds);
  let done = 0;
  onProgress(0, albumIds.length);
  for (const albumId of albumIds) {
    if (token.cancelled) {
      return;
    }
    const ids = await albumAssetIds(albumId, token);
    if (ids) {
      await albumItemsRepo.replaceAlbum(db, albumId, ids);
    }
    done += 1;
    onProgress(done, albumIds.length);
  }
}
