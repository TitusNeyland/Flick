import { Platform } from 'react-native';
import { Asset } from 'expo-media-library';
import * as MediaLibrary from 'expo-media-library/legacy';
import { FlickVision } from '@modules/flick-vision';

import type { MediaAsset } from '@/domain/types';
import type { PhotoAsset, PhotoCollection, PhotoPage, SortOrder } from '@/types';
import { ALL_PHOTOS_ID, PAGE_SIZE, VIDEOS_ID } from '@/utils/constants';

function mapAsset(asset: MediaLibrary.Asset): PhotoAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    filename: asset.filename,
    creationTime: asset.creationTime,
    mediaType: asset.mediaType === MediaLibrary.MediaType.video ? 'video' : 'photo',
    duration: asset.duration,
  };
}

export function toPhotoAsset(asset: MediaAsset): PhotoAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    filename: asset.filename,
    creationTime: asset.creationTime,
    mediaType: asset.mediaType,
    duration: asset.duration,
  };
}

function buildQuery(
  collection: PhotoCollection,
  after?: string,
  pageSize = PAGE_SIZE,
  order: SortOrder = 'newest',
): MediaLibrary.AssetsOptions {
  const types = collection.mediaTypes ?? ['photo'];
  const options: MediaLibrary.AssetsOptions = {
    first: pageSize,
    mediaType: types.map((type) =>
      type === 'video' ? MediaLibrary.MediaType.video : MediaLibrary.MediaType.photo,
    ),
    // `true` sorts ascending: oldest first.
    sortBy: [[MediaLibrary.SortBy.creationTime, order === 'oldest']],
  };

  if (after) {
    options.after = after;
  }

  if (collection.createdAfter != null) {
    options.createdAfter = collection.createdAfter;
  }
  if (collection.createdBefore != null) {
    options.createdBefore = collection.createdBefore;
  }

  if (collection.useScreenshotSubtype) {
    options.mediaSubtypes = ['screenshot'];
    return options;
  }

  if (collection.albumId) {
    options.album = collection.albumId;
  }

  return options;
}

export async function fetchPhotoPage(
  collection: PhotoCollection,
  after?: string,
  order: SortOrder = 'newest',
  pageSize = PAGE_SIZE,
): Promise<PhotoPage> {
  const result = await MediaLibrary.getAssetsAsync(buildQuery(collection, after, pageSize, order));

  return {
    assets: result.assets.map(mapAsset),
    endCursor: result.endCursor,
    hasNextPage: result.hasNextPage,
    totalCount: result.totalCount,
  };
}

/**
 * Every asset id in a library-backed source (an album, Screenshots, a month…). Used when starting a
 * source over, to find photos that were kept while reviewing something else. `null` on failure.
 */
export async function fetchSourceAssetIds(collection: PhotoCollection): Promise<Set<string> | null> {
  try {
    const ids = new Set<string>();
    let after: string | undefined;
    let hasNextPage = true;
    while (hasNextPage) {
      const page = await MediaLibrary.getAssetsAsync(buildQuery(collection, after, 1000));
      page.assets.forEach((asset) => ids.add(asset.id));
      hasNextPage = page.hasNextPage && page.assets.length > 0;
      after = page.endCursor;
    }
    return ids;
  } catch {
    return null;
  }
}

export async function fetchCollections(): Promise<PhotoCollection[]> {
  const collections: PhotoCollection[] = [];
  const allPage = await MediaLibrary.getAssetsAsync({
    first: 1,
    mediaType: MediaLibrary.MediaType.photo,
    sortBy: [[MediaLibrary.SortBy.creationTime, false]],
  });

  collections.push({
    id: ALL_PHOTOS_ID,
    title: 'All Photos',
    kind: 'all',
    assetCount: allPage.totalCount,
  });

  const videoPage = await MediaLibrary.getAssetsAsync({
    first: 1,
    mediaType: MediaLibrary.MediaType.video,
  });
  if (videoPage.totalCount > 0) {
    collections.push({
      id: VIDEOS_ID,
      title: 'Videos',
      kind: 'videos',
      mediaTypes: ['video'],
      assetCount: videoPage.totalCount,
    });
  }

  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
  const screenshotsAlbum = albums.find((album) => /^screenshots$/i.test(album.title));
  const favoritesAlbum = albums.find((album) => /^favourites?$/i.test(album.title));

  if (Platform.OS === 'ios') {
    try {
      const screenshotPage = await MediaLibrary.getAssetsAsync({
        first: 1,
        mediaType: MediaLibrary.MediaType.photo,
        mediaSubtypes: ['screenshot'],
      });
      collections.push({
        id: 'screenshots',
        title: 'Screenshots',
        kind: 'screenshots',
        albumId: screenshotsAlbum?.id,
        useScreenshotSubtype: true,
        assetCount: screenshotPage.totalCount,
      });
    } catch {
      if (screenshotsAlbum) {
        collections.push({
          id: 'screenshots',
          title: 'Screenshots',
          kind: 'screenshots',
          albumId: screenshotsAlbum.id,
          assetCount: screenshotsAlbum.assetCount,
        });
      }
    }
  } else if (screenshotsAlbum) {
    collections.push({
      id: 'screenshots',
      title: 'Screenshots',
      kind: 'screenshots',
      albumId: screenshotsAlbum.id,
      assetCount: screenshotsAlbum.assetCount,
    });
  }

  if (favoritesAlbum) {
    collections.push({
      id: 'favorites',
      title: 'Favorites',
      kind: 'favorites',
      albumId: favoritesAlbum.id,
      mediaTypes: ['photo', 'video'],
      assetCount: favoritesAlbum.assetCount,
    });
  }

  const reserved = new Set([
    'screenshots',
    'favorites',
    'favourites',
    'recents',
    'recent',
    'all photos',
    'recently deleted',
    'hidden',
  ]);

  const userAlbums = albums
    .filter((album) => album.type !== 'moment' && album.type !== 'smartAlbum')
    .filter((album) => !reserved.has(album.title.toLowerCase()))
    .filter((album) => album.assetCount > 0)
    .sort((a, b) => b.assetCount - a.assetCount)
    .slice(0, 16);

  for (const album of userAlbums) {
    collections.push({
      id: `album:${album.id}`,
      title: album.title,
      kind: 'album',
      albumId: album.id,
      mediaTypes: ['photo', 'video'],
      assetCount: album.assetCount,
    });
  }

  return collections;
}

/** Every asset id in one album, for custom recipes. `null` when the album cannot be read. */
export async function fetchAlbumAssetIds(albumId: string): Promise<Set<string> | null> {
  try {
    const ids = new Set<string>();
    let after: string | undefined;
    let hasNextPage = true;
    while (hasNextPage) {
      const page = await MediaLibrary.getAssetsAsync({
        album: albumId,
        first: 500,
        after,
        mediaType: [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video],
      });
      page.assets.forEach((asset) => ids.add(asset.id));
      hasNextPage = page.hasNextPage && page.assets.length > 0;
      after = page.endCursor;
    }
    return ids;
  } catch {
    return null;
  }
}

export async function getPhotoInfo(assetId: string): Promise<{
  uri: string;
  localUri?: string;
  isNetworkAsset?: boolean;
  creationTime: number;
  filename: string;
  width: number;
  height: number;
} | null> {
  try {
    const info = await MediaLibrary.getAssetInfoAsync(assetId, {
      shouldDownloadFromNetwork: false,
    });
    return {
      uri: info.uri,
      localUri: info.localUri,
      isNetworkAsset: info.isNetworkAsset,
      creationTime: info.creationTime,
      filename: info.filename,
      width: info.width,
      height: info.height,
    };
  } catch {
    return null;
  }
}

export async function resolvePreviewUri(assetId: string): Promise<string | null> {
  return resolveDisplayUri(assetId);
}

/**
 * URIs that expo-image can load straight from the photo library, computed synchronously so the
 * card can start rendering immediately. Ordered from most to least preferred.
 *
 * - iOS: `ph://<localIdentifier>` is handled by expo-image's Photo Library loader, which requests
 *   a rendition sized to the view (fast, low memory) and can pull iCloud-only originals.
 * - Android: `content://` MediaStore URIs work under scoped storage and partial ("selected photos")
 *   access, unlike raw `file://` paths. The legacy `file://` URI is kept as a backup.
 */
export function getDisplayCandidates(photo: Pick<PhotoAsset, 'id' | 'uri'>): string[] {
  const candidates: string[] = [];

  if (Platform.OS === 'ios') {
    candidates.push(photo.uri?.startsWith('ph://') ? photo.uri : `ph://${photo.id}`);
  } else if (Platform.OS === 'android') {
    if (photo.uri?.startsWith('content://')) {
      candidates.push(photo.uri);
    } else if (/^\d+$/.test(photo.id)) {
      candidates.push(`content://media/external/images/media/${photo.id}`);
    }
    if (photo.uri && isFileBackedUri(photo.uri)) {
      candidates.push(photo.uri);
    }
  } else if (photo.uri) {
    candidates.push(photo.uri);
  }

  return dedupe(candidates);
}

const displayUriCache = new Map<string, string>();

export function getCachedDisplayUri(assetId: string): string | undefined {
  return displayUriCache.get(assetId);
}

function dedupe(uris: string[]): string[] {
  return [...new Set(uris.filter(Boolean))];
}

function isFileBackedUri(uri: string): boolean {
  return (
    uri.startsWith('file:') ||
    uri.startsWith('content:') ||
    uri.startsWith('http://') ||
    uri.startsWith('https://') ||
    uri.startsWith('data:')
  );
}

/** The new `Asset` class wants `ph://` IDs on iOS and `content://` IDs on Android. */
async function toNextAssetId(assetId: string, listUri?: string): Promise<string | null> {
  if (Platform.OS === 'ios') {
    if (listUri?.startsWith('ph://')) {
      return listUri;
    }
    return assetId.startsWith('ph://') ? assetId : `ph://${assetId}`;
  }

  if (Platform.OS === 'android') {
    if (assetId.startsWith('content://')) {
      return assetId;
    }
    try {
      return await MediaLibrary.getAssetContentUriAsync(assetId);
    } catch {
      return null;
    }
  }

  return null;
}

async function tryNewAssetUri(nextAssetId: string): Promise<string | null> {
  try {
    const uri = await new Asset(nextAssetId).getUri();
    return uri && isFileBackedUri(uri) ? uri : null;
  } catch {
    return null;
  }
}

/**
 * Slower fallbacks used when the direct library URIs fail to load: the exact MediaStore content
 * URI (Android), the asset's resolved file, and finally the legacy `localUri`, downloading from
 * iCloud only if nothing local exists.
 */
export async function resolveFallbackUris(assetId: string, listUri?: string): Promise<string[]> {
  const uris: string[] = [];

  const nextAssetId = await toNextAssetId(assetId, listUri);
  if (nextAssetId) {
    if (Platform.OS === 'android') {
      uris.push(nextAssetId);
    }
    const fileUri = await tryNewAssetUri(nextAssetId);
    if (fileUri) {
      uris.push(fileUri);
    }
  }

  try {
    const info = await MediaLibrary.getAssetInfoAsync(assetId, {
      shouldDownloadFromNetwork: false,
    });
    if (info.localUri) {
      uris.push(info.localUri);
    }
    if (info.uri && isFileBackedUri(info.uri)) {
      uris.push(info.uri);
    }
    if (uris.length === 0 && info.isNetworkAsset) {
      const downloaded = await MediaLibrary.getAssetInfoAsync(assetId, {
        shouldDownloadFromNetwork: true,
      });
      if (downloaded.localUri) {
        uris.push(downloaded.localUri);
      }
    }
  } catch {
    // Fall through to the URI from the asset list.
  }

  if (listUri && isFileBackedUri(listUri)) {
    uris.push(listUri);
  }

  return dedupe(uris);
}

/** Resolves a full-resolution file URI (used by the zoomable preview). */
export async function resolveDisplayUri(
  assetId: string,
  listUri?: string,
): Promise<string | null> {
  const cached = displayUriCache.get(assetId);
  if (cached) {
    return cached;
  }

  const [best] = await resolveFallbackUris(assetId, listUri);
  if (best) {
    displayUriCache.set(assetId, best);
    return best;
  }
  return null;
}

/**
 * What to hand the video player for a library video. On iOS this is the `ph://` id: expo-video asks
 * Photos for the video itself (fetching it from iCloud if needed), which works for edited and
 * Photos-managed videos whose file paths the app is not allowed to open directly.
 */
export function libraryVideoUri(assetId: string): string {
  return assetId.startsWith('ph://') ? assetId : `ph://${assetId}`;
}

/**
 * A copy of a library video in Flick's own storage, which always plays and shares. iOS build only;
 * `null` elsewhere, for iCloud-only videos when `allowDownload` is false, or if the copy fails.
 */
export async function copyLibraryVideo(assetId: string, allowDownload: boolean): Promise<string | null> {
  if (Platform.OS !== 'ios' || !FlickVision) {
    return null;
  }
  try {
    return await FlickVision.exportVideo(assetId, allowDownload);
  } catch {
    return null;
  }
}

/** A local `file://` URI suitable for sharing; downloads from iCloud only when asked. */
export async function resolveShareableUri(assetId: string, allowDownload: boolean): Promise<string | null> {
  try {
    const info = await MediaLibrary.getAssetInfoAsync(assetId, {
      shouldDownloadFromNetwork: allowDownload,
    });
    if (Platform.OS === 'ios' && info.mediaType === MediaLibrary.MediaType.video) {
      // Photos often answers with an internal file (…/PhotoData/Metadata/…) that other apps
      // can't open, so the share sheet would fail. A copy always works.
      const copy = await copyLibraryVideo(assetId, allowDownload);
      if (copy) {
        return copy;
      }
    }
    return info.localUri ?? null;
  } catch {
    return null;
  }
}

export async function assetStillExists(assetId: string): Promise<boolean> {
  const info = await getPhotoInfo(assetId);
  return info !== null;
}

export function subscribeToLibraryChanges(
  listener: (event: MediaLibrary.MediaLibraryAssetsChangeEvent) => void,
): { remove: () => void } {
  return MediaLibrary.addListener(listener);
}
