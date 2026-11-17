import { hammingHex, pairKey, stableGroupId, UnionFind } from './hash';
import { assessBestShot } from './quality';
import type {
  MediaAnalysis,
  MediaAsset,
  SimilarKind,
  SimilarPhotoGroup,
  SimilaritySensitivity,
} from './types';

/** Photos further apart than this are never compared for "similar shots". */
export const SIMILAR_WINDOW_MS = 5 * 60 * 1000;
export const MAX_NEIGHBORS = 8;
/** Consecutive shots this close together form a burst sequence rather than loosely similar shots. */
export const BURST_GAP_MS = 2000;

/**
 * Vision feature-print distance cut-offs. Revision 1 prints (iOS 13–16) are unnormalised and
 * produce larger distances than revision 2 (iOS 17+), so each revision gets its own scale.
 */
export const FEATURE_PRINT_THRESHOLDS: Record<SimilaritySensitivity, { rev1: number; rev2: number }> = {
  strict: { rev1: 10, rev2: 0.35 },
  balanced: { rev1: 14, rev2: 0.5 },
  loose: { rev1: 18, rev2: 0.65 },
};

/**
 * No sensitivity treats a pair further apart than this as similar, so distances above it never
 * need to be loaded into memory. (Revision 2 distances are far below it on every scale.)
 */
export const MAX_RELEVANT_DISTANCE = FEATURE_PRINT_THRESHOLDS.loose.rev1;

/** dHash Hamming cut-offs used when no feature print is available for the pair. */
export const HAMMING_THRESHOLDS: Record<SimilaritySensitivity, number> = {
  strict: 8,
  balanced: 12,
  loose: 16,
};

function orientation(asset: MediaAsset): 'portrait' | 'landscape' | 'square' {
  if (asset.width <= 0 || asset.height <= 0) {
    return 'square';
  }
  const ratio = asset.width / asset.height;
  if (ratio > 1.1) {
    return 'landscape';
  }
  if (ratio < 0.9) {
    return 'portrait';
  }
  return 'square';
}

function comparable(a: MediaAsset, b: MediaAsset): boolean {
  return a.isScreenshot === b.isScreenshot && orientation(a) === orientation(b);
}

/** Pairs of photos taken close together in time that are worth comparing. */
export function similarityCandidates(assets: readonly MediaAsset[]): [string, string][] {
  const photos = assets
    .filter((asset) => asset.mediaType === 'photo' && asset.creationTime > 0)
    .sort((a, b) => a.creationTime - b.creationTime);

  const pairs: [string, string][] = [];
  for (let i = 0; i < photos.length; i += 1) {
    const a = photos[i]!;
    for (let j = i + 1; j < photos.length && j - i <= MAX_NEIGHBORS; j += 1) {
      const b = photos[j]!;
      if (b.creationTime - a.creationTime > SIMILAR_WINDOW_MS) {
        break;
      }
      if (comparable(a, b)) {
        pairs.push([a.id, b.id]);
      }
    }
  }
  return pairs;
}

export interface PairEvidence {
  hamming: number | null;
  distance: number | null;
  revision: number | null;
}

export function isSimilarPair(evidence: PairEvidence, sensitivity: SimilaritySensitivity): boolean {
  if (evidence.distance != null && evidence.revision != null) {
    const limits = FEATURE_PRINT_THRESHOLDS[sensitivity];
    const limit = evidence.revision >= 2 ? limits.rev2 : limits.rev1;
    return evidence.distance <= limit;
  }
  if (evidence.hamming != null) {
    return evidence.hamming <= HAMMING_THRESHOLDS[sensitivity];
  }
  return false;
}

/**
 * Gathers what is known about a pair. When both photos have comparable feature prints the print
 * verdict is final: a pair missing from `distances` is treated as far apart (`Infinity`) rather
 * than falling back to the coarser dHash, which is what lets callers load only near distances.
 */
export function evidenceFor(
  a: string,
  b: string,
  analyses: ReadonlyMap<string, MediaAnalysis>,
  distances: ReadonlyMap<string, number>,
): PairEvidence {
  const first = analyses.get(a);
  const second = analyses.get(b);
  const hamming =
    first?.dhash && second?.dhash ? hammingHex(first.dhash, second.dhash) : null;
  const revision =
    first?.printRevision != null && first.printRevision === second?.printRevision
      ? first.printRevision
      : null;
  const stored = distances.get(pairKey(a, b));
  const bothPrinted = Boolean(first?.hasFeaturePrint && second?.hasFeaturePrint && revision != null);
  const distance = stored ?? (bothPrinted ? Number.POSITIVE_INFINITY : null);
  return { hamming, distance, revision };
}

/** A sequence is a burst when every shot follows the previous one within `BURST_GAP_MS`. */
export function classifySequence(members: readonly MediaAsset[]): SimilarKind {
  for (let i = 1; i < members.length; i += 1) {
    if (members[i]!.creationTime - members[i - 1]!.creationTime > BURST_GAP_MS) {
      return 'similar';
    }
  }
  return 'burst';
}

export function groupSimilarPhotos(
  assets: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
  distances: ReadonlyMap<string, number>,
  sensitivity: SimilaritySensitivity,
): SimilarPhotoGroup[] {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const unions = new UnionFind();

  for (const [a, b] of similarityCandidates(assets)) {
    if (isSimilarPair(evidenceFor(a, b, analyses, distances), sensitivity)) {
      unions.union(a, b);
    }
  }

  const groups: SimilarPhotoGroup[] = [];
  for (const ids of unions.groups()) {
    if (ids.length < 2) {
      continue;
    }
    const members = ids
      .map((id) => byId.get(id))
      .filter((asset): asset is MediaAsset => Boolean(asset))
      .sort((x, y) => x.creationTime - y.creationTime);
    if (members.length < 2) {
      continue;
    }
    groups.push({
      id: stableGroupId('sim', members.map((asset) => asset.id)),
      kind: classifySequence(members),
      assetIds: members.map((asset) => asset.id),
      startTime: members[0]!.creationTime,
      endTime: members[members.length - 1]!.creationTime,
      suggestion: assessBestShot(members, analyses),
    });
  }

  return groups.sort((a, b) => b.endTime - a.endTime);
}

/** Candidate pairs whose feature-print distance has not been computed yet. */
export function pairsNeedingDistance(
  assets: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
  known: ReadonlySet<string>,
): [string, string][] {
  return similarityCandidates(assets).filter(([a, b]) => {
    if (known.has(pairKey(a, b))) {
      return false;
    }
    return Boolean(analyses.get(a)?.hasFeaturePrint && analyses.get(b)?.hasFeaturePrint);
  });
}
