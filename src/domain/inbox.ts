import type { CleanupHistoryEntry, MediaAsset } from './types';

/** Session sizes offered on Home. `null` means everything new. */
export const INBOX_SIZES: readonly (number | null)[] = [10, 25, null];

export interface InboxContext {
  /** Assets first seen after this moment are "new". */
  baseline: number;
  decidedIds: ReadonlySet<string>;
  protectedIds: ReadonlySet<string>;
}

/**
 * Photos and videos discovered since the last completed cleanup that have not been reviewed.
 * Discovery time (not capture time) is used, so an old photo imported yesterday still counts.
 * Order is stable: newest discovery first, then newest capture.
 */
export function inboxCandidates(assets: readonly MediaAsset[], ctx: InboxContext): MediaAsset[] {
  return assets
    .filter(
      (asset) =>
        asset.firstSeenAt > 0 &&
        asset.firstSeenAt > ctx.baseline &&
        !ctx.decidedIds.has(asset.id) &&
        !ctx.protectedIds.has(asset.id),
    )
    .sort((a, b) => b.firstSeenAt - a.firstSeenAt || b.creationTime - a.creationTime || a.id.localeCompare(b.id));
}

/**
 * The moment "new since your last cleanup" counts from: the later of the user's explicit
 * "mark as caught up" and the most recent confirmed deletion. Before the first complete library
 * scan there is no baseline, so nothing is reported as new.
 */
export function inboxBaseline(params: {
  caughtUpAt: number | null;
  history: readonly CleanupHistoryEntry[];
  firstScanCompletedAt: number | null;
}): number | null {
  const latestCleanup = params.history.reduce((max, entry) => Math.max(max, entry.createdAt), 0);
  const base = Math.max(params.caughtUpAt ?? 0, latestCleanup);
  if (base > 0) {
    return base;
  }
  return params.firstScanCompletedAt;
}

export function takeInbox(candidates: readonly MediaAsset[], size: number | null): MediaAsset[] {
  return size == null ? [...candidates] : candidates.slice(0, Math.max(0, size));
}
