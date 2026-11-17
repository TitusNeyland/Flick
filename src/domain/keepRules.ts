import type { MediaAnalysis, MediaAsset } from './types';

/**
 * Smart Keep Rules. Protecting rules keep photos out of automatic selections and hold them back
 * at deletion time unless the user explicitly includes them. Flagging rules never block anything;
 * they only earn the photo a second look in Review.
 */
export interface KeepRules {
  protectFavorites: boolean;
  protectCollections: boolean;
  /** Photos album ids whose members are protected. */
  protectAlbumIds: string[];
  flagDocuments: boolean;
  flagTextScreenshots: boolean;
}

export const DEFAULT_KEEP_RULES: KeepRules = {
  protectFavorites: true,
  protectCollections: true,
  protectAlbumIds: [],
  flagDocuments: true,
  flagTextScreenshots: true,
};

export function parseKeepRules(raw: string | null | undefined): KeepRules {
  if (!raw) {
    return DEFAULT_KEEP_RULES;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<KeepRules> | null;
    if (!parsed || typeof parsed !== 'object') {
      return DEFAULT_KEEP_RULES;
    }
    return {
      protectFavorites: parsed.protectFavorites ?? DEFAULT_KEEP_RULES.protectFavorites,
      protectCollections: parsed.protectCollections ?? DEFAULT_KEEP_RULES.protectCollections,
      protectAlbumIds: Array.isArray(parsed.protectAlbumIds)
        ? parsed.protectAlbumIds.filter((id): id is string => typeof id === 'string')
        : [],
      flagDocuments: parsed.flagDocuments ?? DEFAULT_KEEP_RULES.flagDocuments,
      flagTextScreenshots: parsed.flagTextScreenshots ?? DEFAULT_KEEP_RULES.flagTextScreenshots,
    };
  } catch {
    return DEFAULT_KEEP_RULES;
  }
}

export type KeepReason =
  | { kind: 'manual' }
  | { kind: 'favorite' }
  | { kind: 'collection'; names: string[] }
  | { kind: 'album'; title: string }
  | { kind: 'document'; confidence: number }
  | { kind: 'textScreenshot'; characters: number };

/** Reasons that hold a photo back from deletion (as opposed to merely flagging it). */
const PROTECTING: ReadonlySet<KeepReason['kind']> = new Set(['manual', 'favorite', 'collection', 'album']);

export function isProtectingReason(reason: KeepReason): boolean {
  return PROTECTING.has(reason.kind);
}

/**
 * Vision's document segmentation returns a confidence for "this frame contains a document".
 * Only very confident results are flagged, so ordinary photos with a bit of signage do not trip it.
 */
export const DOCUMENT_CONFIDENCE = 0.85;
/** A screenshot with at least this much recognised text is probably something saved on purpose. */
export const TEXT_SCREENSHOT_MIN_CHARS = 80;

export function isDocumentLike(analysis: MediaAnalysis | undefined): boolean {
  return Boolean(
    analysis &&
      analysis.status === 'ok' &&
      analysis.documentConfidence != null &&
      analysis.documentConfidence >= DOCUMENT_CONFIDENCE,
  );
}

export interface KeepRuleContext {
  manualProtectedIds: ReadonlySet<string>;
  collectionNamesByAsset: ReadonlyMap<string, string[]>;
  /** asset id -> ids of the indexed (rule-protected) albums it belongs to. */
  albumsByAsset: ReadonlyMap<string, string[]>;
  albumTitles: ReadonlyMap<string, string>;
  analyses: ReadonlyMap<string, MediaAnalysis>;
  /** Recognised text length per screenshot. */
  ocrLengths: ReadonlyMap<string, number>;
}

export function keepReasonsFor(asset: MediaAsset, rules: KeepRules, ctx: KeepRuleContext): KeepReason[] {
  const reasons: KeepReason[] = [];
  if (ctx.manualProtectedIds.has(asset.id)) {
    reasons.push({ kind: 'manual' });
  }
  if (rules.protectFavorites && asset.isFavorite) {
    reasons.push({ kind: 'favorite' });
  }
  if (rules.protectCollections) {
    const names = ctx.collectionNamesByAsset.get(asset.id);
    if (names && names.length > 0) {
      reasons.push({ kind: 'collection', names });
    }
  }
  if (rules.protectAlbumIds.length > 0) {
    const albums = ctx.albumsByAsset.get(asset.id);
    if (albums) {
      for (const albumId of albums) {
        if (rules.protectAlbumIds.includes(albumId)) {
          reasons.push({ kind: 'album', title: ctx.albumTitles.get(albumId) ?? 'an album' });
        }
      }
    }
  }
  if (rules.flagDocuments && !asset.isScreenshot && asset.mediaType === 'photo') {
    const analysis = ctx.analyses.get(asset.id);
    if (isDocumentLike(analysis)) {
      reasons.push({ kind: 'document', confidence: analysis!.documentConfidence! });
    }
  }
  if (rules.flagTextScreenshots && asset.isScreenshot) {
    const characters = ctx.ocrLengths.get(asset.id) ?? 0;
    if (characters >= TEXT_SCREENSHOT_MIN_CHARS) {
      reasons.push({ kind: 'textScreenshot', characters });
    }
  }
  return reasons;
}

export interface Protection {
  /** Every asset held back from deletion by hand or by a protecting rule. */
  protectedIds: Set<string>;
  /** Reasons for every asset that has at least one, protecting or flagging. */
  reasons: Map<string, KeepReason[]>;
}

export function buildProtection(
  assets: readonly MediaAsset[],
  rules: KeepRules,
  ctx: KeepRuleContext,
): Protection {
  const protectedIds = new Set<string>(ctx.manualProtectedIds);
  const reasons = new Map<string, KeepReason[]>();
  for (const asset of assets) {
    const list = keepReasonsFor(asset, rules, ctx);
    if (list.length === 0) {
      continue;
    }
    reasons.set(asset.id, list);
    if (list.some(isProtectingReason)) {
      protectedIds.add(asset.id);
    }
  }
  // Manually protected ids that are not (or not yet) in the index still count.
  for (const id of ctx.manualProtectedIds) {
    if (!reasons.has(id)) {
      reasons.set(id, [{ kind: 'manual' }]);
    }
  }
  return { protectedIds, reasons };
}

export function keepReasonLabel(reason: KeepReason): string {
  switch (reason.kind) {
    case 'manual':
      return 'You protected this photo';
    case 'favorite':
      return 'In your Favorites';
    case 'collection':
      return reason.names.length === 1
        ? `In your ${reason.names[0]} collection`
        : `In ${reason.names.length} of your collections`;
    case 'album':
      return `In your ${reason.title} album`;
    case 'document':
      return 'Looks like a document';
    case 'textScreenshot':
      return 'Screenshot with readable text';
  }
}
