import { useCallback, useMemo } from 'react';
import { router } from 'expo-router';

import { inboxCandidates, takeInbox } from '@/domain/inbox';
import {
  buildCustomQueue,
  buildRecipeQueue,
  getRecipe,
  type RecipeContext,
  type RecipeId,
  type RecipeParams,
  type RecipeQueue,
} from '@/domain/recipes';
import type { CustomRecipe, MediaAsset } from '@/domain/types';
import { useLibrary } from '@/features/library/LibraryProvider';
import { useNow } from '@/hooks/useNow';
import { useSession } from '@/hooks/useSession';
import { fetchAlbumAssetIds, toPhotoAsset } from '@/services/photoService';
import type { CollectionKind } from '@/types';

export const LARGE_VIDEO_BYTES = 50 * 1000 * 1000;
export const LONG_VIDEO_SECONDS = 60;
export const INBOX_SOURCE_ID = 'inbox';

export interface CleanupStats {
  duplicates: { groups: number; items: number; exactGroups: number };
  similar: { groups: number; items: number; bursts: number };
  blurry: number;
  screenshots: number;
  screenRecordings: number;
  largeVideos: { count: number; sizeBased: boolean };
  videos: number;
}

export function isLargeVideo(asset: MediaAsset, sizeBased: boolean): boolean {
  if (asset.mediaType !== 'video') {
    return false;
  }
  return sizeBased
    ? (asset.fileSize ?? 0) >= LARGE_VIDEO_BYTES
    : asset.duration >= LONG_VIDEO_SECONDS;
}

export function useCleanupStats(): CleanupStats {
  const { assets, duplicateGroups, similarGroups, blurCandidates, dismissedGroups, showdownResults } = useLibrary();

  return useMemo(() => {
    const visibleDuplicates = duplicateGroups.filter((group) => !dismissedGroups.has(group.id));
    const visibleSimilar = similarGroups.filter(
      (group) => !dismissedGroups.has(group.id) && !showdownResults.has(group.id),
    );
    let screenshots = 0;
    let screenRecordings = 0;
    let videos = 0;
    let sizedVideos = 0;
    for (const asset of assets) {
      if (asset.isScreenshot) {
        screenshots += 1;
      }
      if (asset.mediaType === 'video') {
        videos += 1;
        if (asset.isScreenRecording) {
          screenRecordings += 1;
        }
        if (asset.fileSize != null) {
          sizedVideos += 1;
        }
      }
    }
    const sizeBased = videos > 0 && sizedVideos === videos;
    const largeVideos = assets.filter((asset) => isLargeVideo(asset, sizeBased)).length;

    return {
      duplicates: {
        groups: visibleDuplicates.length,
        items: visibleDuplicates.reduce((sum, group) => sum + group.assetIds.length, 0),
        exactGroups: visibleDuplicates.filter((group) => group.kind === 'exact').length,
      },
      similar: {
        groups: visibleSimilar.length,
        items: visibleSimilar.reduce((sum, group) => sum + group.assetIds.length, 0),
        bursts: visibleSimilar.filter((group) => group.kind === 'burst').length,
      },
      blurry: blurCandidates.length,
      screenshots,
      screenRecordings,
      largeVideos: { count: largeVideos, sizeBased },
      videos,
    };
  }, [assets, blurCandidates, dismissedGroups, duplicateGroups, showdownResults, similarGroups]);
}

/** Actions shared by every cleanup screen. Marking only queues items for the Review screen. */
export function useCleanupActions(sourceTitle: string) {
  const session = useSession();
  const library = useLibrary();
  const pendingSet = useMemo(() => new Set(session.pendingIds), [session.pendingIds]);
  const { setPreviewPhoto, markMany } = session;

  const openPreview = useCallback(
    (asset: MediaAsset) => {
      setPreviewPhoto(toPhotoAsset(asset));
      router.push('/preview');
    },
    [setPreviewPhoto],
  );

  const markForDeletion = useCallback(
    (assets: MediaAsset[]) => {
      if (assets.length > 0) {
        markMany(assets.map(toPhotoAsset), 'delete', sourceTitle);
      }
    },
    [markMany, sourceTitle],
  );

  const keep = useCallback(
    (assets: MediaAsset[]) => {
      if (assets.length > 0) {
        markMany(assets.map(toPhotoAsset), 'keep', sourceTitle);
      }
    },
    [markMany, sourceTitle],
  );

  return {
    pendingSet,
    pendingCount: session.pendingCount,
    openPreview,
    markForDeletion,
    keep,
    protect: library.protect,
    unprotect: library.unprotect,
  };
}

export interface LaunchOptions {
  id?: string;
  title: string;
  kind: CollectionKind;
  assets: MediaAsset[];
  /** Ranked by size or length: keep this order rather than sorting by date. */
  ranked?: boolean;
}

/** Starts swipe sessions over a fixed list of assets and switches to the Swipe tab. */
export function useSessionLauncher() {
  const session = useSession();
  const library = useLibrary();
  const decidedIds = useMemo(() => new Set(Object.keys(session.decisions)), [session.decisions]);
  const { startSession } = session;
  const now = useNow();

  const context = useMemo<RecipeContext>(
    () => ({
      assets: library.assets,
      decidedIds,
      protectedIds: library.protectedIds,
      duplicateGroups: library.duplicateGroups.filter((group) => !library.dismissedGroups.has(group.id)),
      now,
      ocrLengths: library.ocrLengths,
    }),
    [decidedIds, library.assets, library.dismissedGroups, library.duplicateGroups, library.ocrLengths, library.protectedIds, now],
  );

  const launchAssets = useCallback(
    ({ id, title, kind, assets, ranked }: LaunchOptions) => {
      startSession({ id, title, kind, assets: assets.map(toPhotoAsset), ranked });
      router.navigate('/swipe');
    },
    [startSession],
  );

  const previewRecipe = useCallback(
    (recipeId: RecipeId, params: RecipeParams = {}): RecipeQueue => buildRecipeQueue(recipeId, params, context),
    [context],
  );

  const launchRecipe = useCallback(
    (recipeId: RecipeId, params: RecipeParams = {}, title?: string): number => {
      const queue = previewRecipe(recipeId, params);
      if (queue.assets.length === 0) {
        return 0;
      }
      launchAssets({
        id: `recipe:${recipeId}:${JSON.stringify(params)}`,
        title: title ?? getRecipe(recipeId).title,
        kind: 'recipe',
        assets: queue.assets,
        // Big File Hunt goes biggest first; every other built-in recipe is a date range.
        ranked: recipeId === 'big-file-hunt',
      });
      return queue.assets.length;
    },
    [launchAssets, previewRecipe],
  );

  /** Without the album's membership (which costs a library query) this is only an estimate. */
  const previewCustomRecipe = useCallback(
    (recipe: CustomRecipe, albumAssetIds: ReadonlySet<string> | null = null): RecipeQueue =>
      buildCustomQueue(recipe, context, albumAssetIds),
    [context],
  );

  const launchCustomRecipe = useCallback(
    async (recipe: CustomRecipe): Promise<number> => {
      const albumIds = recipe.albumId ? await fetchAlbumAssetIds(recipe.albumId) : null;
      const queue = buildCustomQueue(recipe, context, albumIds);
      if (queue.assets.length === 0) {
        return 0;
      }
      launchAssets({
        id: `custom:${recipe.id}`,
        title: recipe.name,
        kind: 'recipe',
        assets: queue.assets,
        ranked: recipe.sort === 'largest' || recipe.sort === 'longest',
      });
      return queue.assets.length;
    },
    [context, launchAssets],
  );

  return { decidedIds, launchAssets, previewRecipe, launchRecipe, previewCustomRecipe, launchCustomRecipe };
}

/** The Cleanup Inbox: everything discovered since the last completed cleanup, ready to review. */
export function useInbox() {
  const library = useLibrary();
  const { decidedIds, launchAssets } = useSessionLauncher();
  const baseline = library.inboxBaseline;

  const candidates = useMemo(
    () =>
      baseline == null
        ? []
        : inboxCandidates(library.assets, { baseline, decidedIds, protectedIds: library.protectedIds }),
    [baseline, decidedIds, library.assets, library.protectedIds],
  );

  const launch = useCallback(
    (size: number | null) => {
      const assets = takeInbox(candidates, size);
      if (assets.length === 0) {
        return 0;
      }
      launchAssets({
        id: `${INBOX_SOURCE_ID}:${size ?? 'all'}`,
        title: size == null ? 'New since last cleanup' : `${size} new photos`,
        kind: 'list',
        assets,
      });
      return assets.length;
    },
    [candidates, launchAssets],
  );

  return { ready: baseline != null, candidates, count: candidates.length, launch, markCaughtUp: library.markInboxCaughtUp };
}
