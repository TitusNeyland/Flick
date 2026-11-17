import { TEXT_SCREENSHOT_MIN_CHARS } from './keepRules';
import type { CustomRecipe, DuplicateGroup, MediaAsset, MediaKind } from './types';

export type RecipeId =
  | 'screenshot-sweep'
  | 'big-file-hunt'
  | 'weekend-cleanup'
  | 'duplicate-detox'
  | 'one-minute'
  | 'old-memories'
  | 'recent-clutter'
  | 'last-30-days'
  | 'document-check';

export interface RecipeParams {
  /** Screenshot Sweep: only screenshots older than this many days. */
  olderThanDays?: number;
  /** Weekend Cleanup: inclusive capture-time range in ms. */
  range?: { start: number; end: number };
  /** Old Memories: calendar year, and optionally a 0-based month. */
  year?: number;
  month?: number;
  limit?: number;
}

export interface CleanupRecipe {
  id: RecipeId;
  title: string;
  description: string;
  mediaTypes: MediaKind[];
  suggestedAction: 'delete' | 'review';
  defaultLimit?: number;
}

export const RECIPES: CleanupRecipe[] = [
  {
    id: 'screenshot-sweep',
    title: 'Screenshot Sweep',
    description: 'Old screenshots you have not looked at in a while.',
    mediaTypes: ['photo'],
    suggestedAction: 'delete',
  },
  {
    id: 'recent-clutter',
    title: 'Recent Clutter',
    description: 'Screenshots and screen recordings from the last two weeks.',
    mediaTypes: ['photo', 'video'],
    suggestedAction: 'delete',
  },
  {
    id: 'big-file-hunt',
    title: 'Big File Hunt',
    description: 'Your largest photos and videos, biggest first.',
    mediaTypes: ['photo', 'video'],
    suggestedAction: 'review',
    defaultLimit: 60,
  },
  {
    id: 'last-30-days',
    title: 'Last 30 Days',
    description: 'Everything unreviewed from the past month, newest first.',
    mediaTypes: ['photo', 'video'],
    suggestedAction: 'review',
  },
  {
    id: 'weekend-cleanup',
    title: 'Weekend Cleanup',
    description: 'Everything you captured over a weekend, in order.',
    mediaTypes: ['photo', 'video'],
    suggestedAction: 'review',
  },
  {
    id: 'duplicate-detox',
    title: 'Duplicate Detox',
    description: 'Extra copies from your duplicate groups. Keepers stay out.',
    mediaTypes: ['photo'],
    suggestedAction: 'delete',
  },
  {
    id: 'one-minute',
    title: 'Quick 25',
    description: 'A quick stack of 25 photos you have never reviewed.',
    mediaTypes: ['photo'],
    suggestedAction: 'review',
    defaultLimit: 25,
  },
  {
    id: 'document-check',
    title: 'Document Check',
    description: 'Screenshots with readable text, so receipts and codes get a real look.',
    mediaTypes: ['photo'],
    suggestedAction: 'review',
  },
  {
    id: 'old-memories',
    title: 'Old Memories',
    description: 'Revisit one month or year from your past.',
    mediaTypes: ['photo', 'video'],
    suggestedAction: 'review',
  },
];

export interface RecipeContext {
  assets: readonly MediaAsset[];
  /** Any asset with an existing keep/delete decision is already reviewed. */
  decidedIds: ReadonlySet<string>;
  protectedIds: ReadonlySet<string>;
  duplicateGroups: readonly DuplicateGroup[];
  now: number;
  /** Recognised text length per screenshot; needed by Document Check. */
  ocrLengths?: ReadonlyMap<string, number>;
}

export interface RecipeQueue {
  assets: MediaAsset[];
  /** `false` when Big File Hunt had to fall back to video length because sizes are unmeasured. */
  sizeBased: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const RECENT_CLUTTER_DAYS = 14;

export function getRecipe(id: RecipeId): CleanupRecipe {
  return RECIPES.find((recipe) => recipe.id === id)!;
}

export function buildRecipeQueue(
  id: RecipeId,
  params: RecipeParams,
  ctx: RecipeContext,
): RecipeQueue {
  const recipe = getRecipe(id);
  const limit = params.limit ?? recipe.defaultLimit;
  const eligible = ctx.assets.filter(
    (asset) =>
      recipe.mediaTypes.includes(asset.mediaType) &&
      !ctx.decidedIds.has(asset.id) &&
      !ctx.protectedIds.has(asset.id),
  );

  let queue: MediaAsset[] = [];
  let sizeBased = true;

  switch (id) {
    case 'screenshot-sweep': {
      const cutoff = ctx.now - (params.olderThanDays ?? 30) * DAY_MS;
      queue = eligible
        .filter((asset) => asset.isScreenshot && asset.creationTime < cutoff)
        .sort((a, b) => a.creationTime - b.creationTime);
      break;
    }
    case 'recent-clutter': {
      const cutoff = ctx.now - RECENT_CLUTTER_DAYS * DAY_MS;
      queue = eligible
        .filter(
          (asset) =>
            (asset.isScreenshot || asset.isScreenRecording) &&
            (asset.creationTime >= cutoff || asset.firstSeenAt >= cutoff),
        )
        .sort((a, b) => b.creationTime - a.creationTime);
      break;
    }
    case 'big-file-hunt': {
      const sized = eligible.filter((asset) => asset.fileSize != null && asset.fileSize > 0);
      if (sized.length > 0) {
        queue = sized.sort((a, b) => (b.fileSize ?? 0) - (a.fileSize ?? 0));
      } else {
        sizeBased = false;
        queue = eligible
          .filter((asset) => asset.mediaType === 'video')
          .sort((a, b) => b.duration - a.duration);
      }
      break;
    }
    case 'last-30-days': {
      const cutoff = ctx.now - 30 * DAY_MS;
      queue = eligible
        .filter((asset) => asset.creationTime >= cutoff)
        .sort((a, b) => b.creationTime - a.creationTime);
      break;
    }
    case 'weekend-cleanup': {
      const range = params.range;
      queue = range
        ? eligible
            .filter((asset) => asset.creationTime >= range.start && asset.creationTime <= range.end)
            .sort((a, b) => a.creationTime - b.creationTime)
        : [];
      break;
    }
    case 'duplicate-detox': {
      const extras = new Set<string>();
      for (const group of ctx.duplicateGroups) {
        for (const assetId of group.assetIds) {
          if (assetId !== group.suggestedKeeperId) {
            extras.add(assetId);
          }
        }
      }
      queue = eligible.filter((asset) => extras.has(asset.id));
      break;
    }
    case 'one-minute': {
      queue = eligible
        .filter((asset) => !asset.isFavorite)
        .sort((a, b) => b.creationTime - a.creationTime);
      break;
    }
    case 'document-check': {
      const lengths = ctx.ocrLengths;
      queue = lengths
        ? eligible
            .filter((asset) => asset.isScreenshot && (lengths.get(asset.id) ?? 0) >= TEXT_SCREENSHOT_MIN_CHARS)
            .sort((a, b) => b.creationTime - a.creationTime)
        : [];
      break;
    }
    case 'old-memories': {
      if (params.year == null) {
        queue = [];
        break;
      }
      queue = eligible
        .filter((asset) => {
          const date = new Date(asset.creationTime);
          if (date.getFullYear() !== params.year) {
            return false;
          }
          return params.month == null || date.getMonth() === params.month;
        })
        .sort((a, b) => a.creationTime - b.creationTime);
      break;
    }
  }

  return { assets: limit ? queue.slice(0, limit) : queue, sizeBased };
}

/** The most recent Saturday 00:00 – Sunday 23:59 that has fully or partly happened. */
export function lastWeekendRange(now: number, weeksBack = 0): { start: number; end: number } {
  const date = new Date(now);
  const day = date.getDay();
  const daysSinceSaturday = (day + 1) % 7;
  const saturday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceSaturday - weeksBack * 7);
  const end = new Date(saturday.getFullYear(), saturday.getMonth(), saturday.getDate() + 1, 23, 59, 59, 999);
  return { start: saturday.getTime(), end: end.getTime() };
}

// ---------------------------------------------------------------------------------------------
// Custom recipes

export const CUSTOM_RECIPE_LIMITS: readonly (number | null)[] = [25, 50, 100, null];

/**
 * Replays a saved custom recipe against the live index. `albumAssetIds` is the album's current
 * membership (fetched when the recipe runs); it is only consulted when the recipe names an album.
 */
export function buildCustomQueue(
  recipe: CustomRecipe,
  ctx: RecipeContext,
  albumAssetIds: ReadonlySet<string> | null,
): RecipeQueue {
  let list = ctx.assets.filter((asset) => {
    if (!recipe.mediaTypes.includes(asset.mediaType)) {
      return false;
    }
    if (!recipe.includeReviewed && ctx.decidedIds.has(asset.id)) {
      return false;
    }
    if (recipe.respectProtection && ctx.protectedIds.has(asset.id)) {
      return false;
    }
    if (recipe.albumId) {
      if (!albumAssetIds || !albumAssetIds.has(asset.id)) {
        return false;
      }
    }
    if (recipe.range && (asset.creationTime < recipe.range.start || asset.creationTime > recipe.range.end)) {
      return false;
    }
    return true;
  });

  let sizeBased = true;
  switch (recipe.sort) {
    case 'oldest':
      list = list.sort((a, b) => a.creationTime - b.creationTime);
      break;
    case 'largest': {
      const sized = list.filter((asset) => asset.fileSize != null);
      if (sized.length === list.length) {
        list = list.sort((a, b) => (b.fileSize ?? 0) - (a.fileSize ?? 0));
      } else {
        // Unmeasured items would sort as zero bytes and vanish to the end; fall back honestly.
        sizeBased = false;
        list = list.sort((a, b) => b.duration - a.duration || b.width * b.height - a.width * a.height);
      }
      break;
    }
    case 'longest':
      list = list.sort((a, b) => b.duration - a.duration);
      break;
    default:
      list = list.sort((a, b) => b.creationTime - a.creationTime);
  }

  return { assets: recipe.limit ? list.slice(0, recipe.limit) : list, sizeBased };
}

/** One-line description of what a custom recipe selects, for list rows. */
export function describeCustomRecipe(
  recipe: CustomRecipe,
  formatDate: (timestamp: number) => string,
): string {
  const types =
    recipe.mediaTypes.length === 2 ? 'Photos & videos' : recipe.mediaTypes[0] === 'video' ? 'Videos' : 'Photos';
  const parts = [types];
  if (recipe.albumTitle) {
    parts.push(`in ${recipe.albumTitle}`);
  }
  if (recipe.range) {
    parts.push(`${formatDate(recipe.range.start)} – ${formatDate(recipe.range.end)}`);
  }
  const sort =
    recipe.sort === 'largest'
      ? 'largest first'
      : recipe.sort === 'longest'
        ? 'longest first'
        : recipe.sort === 'oldest'
          ? 'oldest first'
          : 'newest first';
  parts.push(recipe.limit ? `${sort}, up to ${recipe.limit}` : sort);
  if (recipe.includeReviewed) {
    parts.push('incl. reviewed');
  }
  return parts.join(' · ');
}
