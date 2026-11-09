import { Platform } from 'react-native';
import { Asset } from 'expo-media-library';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Image } from 'expo-image';

import type { PhotoAsset, PhotoCollection, PhotoPage } from '@/types';
import { ALL_PHOTOS_ID, PAGE_SIZE } from '@/utils/constants';

function mapAsset(asset: MediaLibrary.Asset): PhotoAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    filename: asset.filename,
    creationTime: asset.creationTime,
  };
}

function buildQuery(
  collection: PhotoCollection,
  after?: string,
  pageSize = PAGE_SIZE,
): MediaLibrary.AssetsOptions {
  const options: MediaLibrary.AssetsOptions = {
    first: pageSize,
    mediaType: MediaLibrary.MediaType.photo,
    sortBy: [[MediaLibrary.SortBy.creationTime, false]],
  };

  if (after) {
    options.after = after;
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
  pageSize = PAGE_SIZE,
): Promise<PhotoPage> {
  const result = await MediaLibrary.getAssetsAsync(buildQuery(collection, after, pageSize));

  return {
    assets: result.assets.map(mapAsset),
    endCursor: result.endCursor,
    hasNextPage: result.hasNextPage,
    totalCount: result.totalCount,
  };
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
      assetCount: album.assetCount,
    });
  }

  return collections;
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

const displayUriCache = new Map<string, string>();

export function getCachedDisplayUri(assetId: string): string | undefined {
  return displayUriCache.get(assetId);
}

function rememberDisplayUri(assetId: string, uri: string): string {
  displayUriCache.set(assetId, uri);
  return uri;
}

function isFileBackedUri(uri: string): boolean {
  return (
    uri.startsWith('file:') ||
    uri.startsWith('content:') ||
    uri.startsWith('http://') ||
    uri.startsWith('https://') ||
    uri.startsWith('data:') ||
    uri.startsWith('assets-library:')
  );
}

async function tryNewAssetUri(id: string): Promise<string | null> {
  try {
    const uri = await new Asset(id).getUri();
    if (uri && isFileBackedUri(uri)) {
      return uri;
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolveDisplayUri(
  assetId: string,
  fallbackUri?: string,
): Promise<string | null> {
  const cached = displayUriCache.get(assetId);
  if (cached) {
    return cached;
  }

  const fromNewApi = await tryNewAssetUri(assetId);
  if (fromNewApi) {
    return rememberDisplayUri(assetId, fromNewApi);
  }

  if (fallbackUri && fallbackUri !== assetId) {
    const fromFallbackId = await tryNewAssetUri(fallbackUri);
    if (fromFallbackId) {
      return rememberDisplayUri(assetId, fromFallbackId);
    }
  }

  if (Platform.OS === 'android') {
    try {
      const contentUri = await MediaLibrary.getAssetContentUriAsync(assetId);
      if (contentUri) {
        const fromContent = await tryNewAssetUri(contentUri);
        if (fromContent) {
          return rememberDisplayUri(assetId, fromContent);
        }
        return rememberDisplayUri(assetId, contentUri);
      }
    } catch {
      // Legacy numeric IDs still work with getAssetInfoAsync below.
    }
  }

  try {
    const info = await MediaLibrary.getAssetInfoAsync(assetId, {
      shouldDownloadFromNetwork: false,
    });
    if (info.localUri) {
      return rememberDisplayUri(assetId, info.localUri);
    }

    if (info.isNetworkAsset) {
      const downloaded = await MediaLibrary.getAssetInfoAsync(assetId, {
        shouldDownloadFromNetwork: true,
      });
      const downloadedUri = downloaded.localUri ?? downloaded.uri;
      if (downloadedUri) {
        return rememberDisplayUri(assetId, downloadedUri);
      }
    }

    if (info.uri && isFileBackedUri(info.uri)) {
      return rememberDisplayUri(assetId, info.uri);
    }
  } catch {
    // Fall through to the original URI from the asset list.
  }

  if (fallbackUri && isFileBackedUri(fallbackUri)) {
    return rememberDisplayUri(assetId, fallbackUri);
  }

  return null;
}

export async function assetStillExists(assetId: string): Promise<boolean> {
  const info = await getPhotoInfo(assetId);
  return info !== null;
}

export function prefetchUris(uris: string[]): void {
  const valid = uris.filter(Boolean);
  if (valid.length > 0) {
    void Image.prefetch(valid, 'memory-disk');
  }
}

export function subscribeToLibraryChanges(
  listener: (event: MediaLibrary.MediaLibraryAssetsChangeEvent) => void,
): { remove: () => void } {
  return MediaLibrary.addListener(listener);
}
