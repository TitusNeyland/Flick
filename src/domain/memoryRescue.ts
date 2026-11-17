import type { KeepReason } from './keepRules';
import { dayKey } from './timeline';
import type { MediaAsset } from './types';

export type RescueReason =
  | { kind: 'protected' }
  | { kind: 'favorite' }
  | { kind: 'collection'; name: string }
  | { kind: 'album'; title: string }
  | { kind: 'document' }
  | { kind: 'textScreenshot' }
  | { kind: 'showdownKeeper' }
  | { kind: 'rescuedBefore' }
  | { kind: 'lastFromDay'; day: string }
  | { kind: 'busyDay'; day: string; count: number };

export interface RescueCandidate {
  assetId: string;
  reasons: RescueReason[];
}

export interface RescueContext {
  assetsById: ReadonlyMap<string, MediaAsset>;
  /** Photos protected by hand. Rule-based protection arrives through `keepReasons`. */
  protectedIds: ReadonlySet<string>;
  collectionNamesByAsset: ReadonlyMap<string, string[]>;
  rescuedIds: ReadonlySet<string>;
  /** Non-screenshot items per local day across the whole indexed library. */
  dayCounts: ReadonlyMap<string, number>;
  /** Smart Keep Rule findings per asset (albums, documents, text screenshots). */
  keepReasons?: ReadonlyMap<string, readonly KeepReason[]>;
  /** Photos the user picked as the keeper in a Shot Showdown. */
  showdownKeeperIds?: ReadonlySet<string>;
}

/** A day with at least this many captures looks like an occasion, so it earns a second look. */
export const BUSY_DAY_THRESHOLD = 30;
export const MAX_RESCUE_CANDIDATES = 12;

const WEIGHT: Record<RescueReason['kind'], number> = {
  protected: 6,
  favorite: 5,
  collection: 4,
  album: 4,
  document: 4,
  showdownKeeper: 4,
  textScreenshot: 3,
  rescuedBefore: 3,
  lastFromDay: 2,
  busyDay: 1,
};

/**
 * Conservative, explainable reasons a photo in a deletion batch might matter. We never guess at
 * emotional meaning; every reason maps to a fact the user can verify.
 */
export function findRescueCandidates(
  pendingIds: readonly string[],
  ctx: RescueContext,
  limit = MAX_RESCUE_CANDIDATES,
): RescueCandidate[] {
  const pendingPerDay = new Map<string, number>();
  for (const id of pendingIds) {
    const asset = ctx.assetsById.get(id);
    if (asset && !asset.isScreenshot && asset.creationTime > 0) {
      const key = dayKey(asset.creationTime);
      pendingPerDay.set(key, (pendingPerDay.get(key) ?? 0) + 1);
    }
  }

  const candidates: (RescueCandidate & { weight: number })[] = [];
  for (const id of pendingIds) {
    const asset = ctx.assetsById.get(id);
    const reasons: RescueReason[] = [];

    if (ctx.protectedIds.has(id)) {
      reasons.push({ kind: 'protected' });
    }
    if (asset?.isFavorite) {
      reasons.push({ kind: 'favorite' });
    }
    for (const name of ctx.collectionNamesByAsset.get(id) ?? []) {
      reasons.push({ kind: 'collection', name });
    }
    for (const reason of ctx.keepReasons?.get(id) ?? []) {
      if (reason.kind === 'album') {
        reasons.push({ kind: 'album', title: reason.title });
      } else if (reason.kind === 'document') {
        reasons.push({ kind: 'document' });
      } else if (reason.kind === 'textScreenshot') {
        reasons.push({ kind: 'textScreenshot' });
      }
    }
    if (ctx.showdownKeeperIds?.has(id)) {
      reasons.push({ kind: 'showdownKeeper' });
    }
    if (ctx.rescuedIds.has(id)) {
      reasons.push({ kind: 'rescuedBefore' });
    }
    if (asset && !asset.isScreenshot && asset.creationTime > 0) {
      const key = dayKey(asset.creationTime);
      const total = ctx.dayCounts.get(key) ?? 0;
      const pending = pendingPerDay.get(key) ?? 0;
      if (total > 0 && pending >= total) {
        reasons.push({ kind: 'lastFromDay', day: key });
      } else if (total >= BUSY_DAY_THRESHOLD) {
        reasons.push({ kind: 'busyDay', day: key, count: total });
      }
    }

    if (reasons.length > 0) {
      const weight = reasons.reduce((sum, reason) => sum + WEIGHT[reason.kind], 0);
      candidates.push({ assetId: id, reasons, weight });
    }
  }

  return candidates
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map(({ assetId, reasons }) => ({ assetId, reasons }));
}

/** Rescue is only worth interrupting for when something other than a busy day triggered it. */
export function hasStrongRescueSignal(candidates: readonly RescueCandidate[]): boolean {
  return candidates.some((candidate) =>
    candidate.reasons.some((reason) => reason.kind !== 'busyDay'),
  );
}
