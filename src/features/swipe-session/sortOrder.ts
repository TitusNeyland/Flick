import type { CollectionProgress, PhotoAsset, SortOrder } from '@/types';

export const SORT_ORDERS: readonly { value: SortOrder; title: string; caption: string }[] = [
  { value: 'newest', title: 'Newest first', caption: 'Start with your latest photos' },
  { value: 'oldest', title: 'Oldest first', caption: 'Start from the beginning of your library' },
];

export function readSortOrder(value: unknown): SortOrder {
  return value === 'oldest' ? 'oldest' : 'newest';
}

/**
 * The order to review a fixed list (a month, a recipe, a collection…) in: by date taken, newest or
 * oldest first, whatever order the list was built in. Lists ranked by size or length keep their
 * ranking. Photos taken at the same moment stay in list order.
 */
export function orderFixedList(
  assets: readonly PhotoAsset[],
  order: SortOrder,
  ranked = false,
): PhotoAsset[] {
  if (ranked) {
    return [...assets];
  }
  const direction = order === 'oldest' ? 1 : -1;
  return assets
    .map((asset, index) => ({ asset, index }))
    .sort((a, b) => direction * (a.asset.creationTime - b.asset.creationTime) || a.index - b.index)
    .map(({ asset }) => asset);
}

/**
 * Where to pick a source back up. The saved spot only means something in the order it was saved in;
 * after switching order the source is read from the start, skipping anything already reviewed.
 */
export function resumeCursor(progress: CollectionProgress | undefined, order: SortOrder): string | undefined {
  if (!progress?.resumeAfterId) {
    return undefined;
  }
  return readSortOrder(progress.resumeOrder) === order ? progress.resumeAfterId : undefined;
}
