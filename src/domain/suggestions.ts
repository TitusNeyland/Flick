import { buildRecipeQueue, lastWeekendRange, type RecipeContext, type RecipeId, type RecipeParams } from './recipes';

export interface Suggestion {
  id: string;
  recipe: RecipeId;
  params: RecipeParams;
  /** Number of items the session would contain right now. */
  count: number;
  /** Measured bytes for the queue, when every item has a size. */
  bytes: number | null;
  /** For Old Memories, the calendar month the suggestion points at. */
  month?: { year: number; month: number };
}

const DAY_MS = 86_400_000;
const MIN_MONTH_ITEMS = 12;

function queueBytes(assets: { fileSize: number | null }[]): number | null {
  let total = 0;
  for (const asset of assets) {
    if (asset.fileSize == null) {
      return null;
    }
    total += asset.fileSize;
  }
  return total;
}

/** The month (at least two months old) with the most never-reviewed photos and videos. */
export function busiestUnreviewedMonth(ctx: RecipeContext): { year: number; month: number; count: number } | null {
  const cutoff = ctx.now - 60 * DAY_MS;
  const counts = new Map<string, { year: number; month: number; count: number }>();
  for (const asset of ctx.assets) {
    if (asset.creationTime >= cutoff || asset.isScreenshot || ctx.decidedIds.has(asset.id) || ctx.protectedIds.has(asset.id)) {
      continue;
    }
    const date = new Date(asset.creationTime);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const entry = counts.get(key) ?? { year: date.getFullYear(), month: date.getMonth(), count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  let best: { year: number; month: number; count: number } | null = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }
  return best && best.count >= MIN_MONTH_ITEMS ? best : null;
}

/**
 * Suggestions only appear when the backing recipe would produce a non-empty session, so every
 * count shown on Home is exactly what tapping it will load.
 */
export function buildSuggestions(ctx: RecipeContext, limit = 4): Suggestion[] {
  const out: Suggestion[] = [];

  const push = (id: string, recipe: RecipeId, params: RecipeParams, extra: Partial<Suggestion> = {}) => {
    const queue = buildRecipeQueue(recipe, params, ctx);
    if (queue.assets.length === 0) {
      return;
    }
    out.push({
      id,
      recipe,
      params,
      count: queue.assets.length,
      bytes: queue.sizeBased ? queueBytes(queue.assets) : null,
      ...extra,
    });
  };

  push('duplicates', 'duplicate-detox', {});
  push('screenshots', 'screenshot-sweep', { olderThanDays: 30 });

  const month = busiestUnreviewedMonth(ctx);
  if (month) {
    push(`month-${month.year}-${month.month}`, 'old-memories', { year: month.year, month: month.month }, {
      month: { year: month.year, month: month.month },
    });
  }

  push('weekend', 'weekend-cleanup', { range: lastWeekendRange(ctx.now) });
  push('big-files', 'big-file-hunt', { limit: 40 });

  return out.slice(0, limit);
}
