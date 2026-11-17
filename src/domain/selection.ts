export type BatchIntent = 'delete' | 'keep' | 'protect' | 'collect';

/**
 * "Select all" for a set of visible items. For deletion, protected items are never included
 * by default; the user must tap them individually.
 */
export function selectAllEligible(
  visibleIds: readonly string[],
  intent: BatchIntent,
  protectedIds: ReadonlySet<string>,
): string[] {
  const unique = [...new Set(visibleIds)];
  if (intent !== 'delete') {
    return unique;
  }
  return unique.filter((id) => !protectedIds.has(id));
}

export function toggleSelection(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

export interface DeletionPartition {
  deletable: string[];
  protectedBlocked: string[];
}

/** Splits a deletion batch so protected photos are held back unless explicitly overridden. */
export function partitionForDeletion(
  ids: readonly string[],
  protectedIds: ReadonlySet<string>,
  overrideProtection: boolean,
): DeletionPartition {
  const unique = [...new Set(ids)];
  if (overrideProtection) {
    return { deletable: unique, protectedBlocked: [] };
  }
  return {
    deletable: unique.filter((id) => !protectedIds.has(id)),
    protectedBlocked: unique.filter((id) => protectedIds.has(id)),
  };
}

/** Keep one photo per group and mark the rest, skipping protected and favorite photos. */
export function othersForReview(
  groupIds: readonly string[],
  keeperIds: ReadonlySet<string>,
  shielded: ReadonlySet<string>,
  overrideProtection: boolean,
): { toMark: string[]; skipped: string[] } {
  const toMark: string[] = [];
  const skipped: string[] = [];
  for (const id of groupIds) {
    if (keeperIds.has(id)) {
      continue;
    }
    if (!overrideProtection && shielded.has(id)) {
      skipped.push(id);
    } else {
      toMark.push(id);
    }
  }
  return { toMark, skipped };
}
