import { hammingHex, stableGroupId, UnionFind } from './hash';
import { pixelCount } from './quality';
import type { DuplicateGroup, MediaAnalysis, MediaAsset } from './types';

/** Same pixel dimensions and at most this many differing dHash bits counts as near-identical. */
export const NEAR_DUPLICATE_HAMMING = 3;

export interface KeeperContext {
  protectedIds: ReadonlySet<string>;
  collectionAssetIds: ReadonlySet<string>;
}

/** Protected > favorite > in a collection > more pixels > bigger file > older (likely original). */
export function suggestKeeper(members: readonly MediaAsset[], ctx: KeeperContext): string {
  const ranked = [...members].sort((a, b) => {
    const rank = (asset: MediaAsset) =>
      (ctx.protectedIds.has(asset.id) ? 8 : 0) +
      (asset.isFavorite ? 4 : 0) +
      (ctx.collectionAssetIds.has(asset.id) ? 2 : 0);
    return (
      rank(b) - rank(a) ||
      pixelCount(b) - pixelCount(a) ||
      (b.fileSize ?? 0) - (a.fileSize ?? 0) ||
      a.creationTime - b.creationTime ||
      a.id.localeCompare(b.id)
    );
  });
  return ranked[0]!.id;
}

function reclaimable(members: readonly MediaAsset[], keeperId: string): number | null {
  let total = 0;
  for (const asset of members) {
    if (asset.id === keeperId) {
      continue;
    }
    if (asset.fileSize == null) {
      return null;
    }
    total += asset.fileSize;
  }
  return total;
}

function buildGroup(
  kind: DuplicateGroup['kind'],
  members: MediaAsset[],
  ctx: KeeperContext,
): DuplicateGroup {
  const keeper = suggestKeeper(members, ctx);
  return {
    id: stableGroupId(`dup-${kind}`, members.map((asset) => asset.id)),
    kind,
    assetIds: members.sort((a, b) => a.creationTime - b.creationTime).map((asset) => asset.id),
    suggestedKeeperId: keeper,
    reclaimableBytes: reclaimable(members, keeper),
  };
}

function sizeKey(asset: MediaAsset): string | null {
  if (asset.fileSize == null || asset.width <= 0 || asset.height <= 0) {
    return null;
  }
  return `${asset.width}x${asset.height}:${asset.fileSize}`;
}

/**
 * Photos that could be byte-identical: only files with identical dimensions *and* identical
 * byte counts can share a SHA-256, so only those are worth hashing.
 */
export function hashCandidates(
  assets: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
): string[] {
  const buckets = new Map<string, string[]>();
  for (const asset of assets) {
    if (asset.mediaType !== 'photo') {
      continue;
    }
    const key = sizeKey(asset);
    if (!key) {
      continue;
    }
    const list = buckets.get(key);
    if (list) {
      list.push(asset.id);
    } else {
      buckets.set(key, [asset.id]);
    }
  }

  const ids: string[] = [];
  for (const list of buckets.values()) {
    if (list.length < 2) {
      continue;
    }
    for (const id of list) {
      if (analyses.get(id)?.hashStatus == null) {
        ids.push(id);
      }
    }
  }
  return ids;
}

/**
 * Exact groups share a verified SHA-256 of the original file. Near groups have identical
 * dimensions and nearly identical perceptual hashes, but their bytes were not proven equal
 * (for example re-saved copies, or originals that only exist in iCloud).
 */
export function findDuplicateGroups(
  assets: readonly MediaAsset[],
  analyses: ReadonlyMap<string, MediaAnalysis>,
  ctx: KeeperContext,
): DuplicateGroup[] {
  const photos = assets.filter((asset) => asset.mediaType === 'photo');
  const groups: DuplicateGroup[] = [];
  const inExact = new Set<string>();

  const byHash = new Map<string, MediaAsset[]>();
  for (const asset of photos) {
    const hash = analyses.get(asset.id)?.contentHash;
    if (!hash) {
      continue;
    }
    const list = byHash.get(hash);
    if (list) {
      list.push(asset);
    } else {
      byHash.set(hash, [asset]);
    }
  }
  for (const members of byHash.values()) {
    if (members.length < 2) {
      continue;
    }
    members.forEach((asset) => inExact.add(asset.id));
    groups.push(buildGroup('exact', members, ctx));
  }

  const byDims = new Map<string, MediaAsset[]>();
  for (const asset of photos) {
    if (inExact.has(asset.id) || !analyses.get(asset.id)?.dhash) {
      continue;
    }
    const key = `${asset.width}x${asset.height}:${asset.isScreenshot ? 's' : 'p'}`;
    const list = byDims.get(key);
    if (list) {
      list.push(asset);
    } else {
      byDims.set(key, [asset]);
    }
  }

  const unions = new UnionFind();
  const byId = new Map(photos.map((asset) => [asset.id, asset]));
  for (const bucket of byDims.values()) {
    if (bucket.length < 2) {
      continue;
    }
    // Pigeonhole: two 64-bit hashes within 3 bits must agree on at least one 16-bit band.
    const bands = new Map<string, string[]>();
    for (const asset of bucket) {
      const hash = analyses.get(asset.id)!.dhash!;
      for (let band = 0; band < 4; band += 1) {
        const key = `${band}:${hash.slice(band * 4, band * 4 + 4)}`;
        const list = bands.get(key);
        if (list) {
          list.push(asset.id);
        } else {
          bands.set(key, [asset.id]);
        }
      }
    }
    for (const ids of bands.values()) {
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          const a = ids[i]!;
          const b = ids[j]!;
          const distance = hammingHex(analyses.get(a)!.dhash!, analyses.get(b)!.dhash!);
          if (distance <= NEAR_DUPLICATE_HAMMING) {
            unions.union(a, b);
          }
        }
      }
    }
  }

  for (const ids of unions.groups()) {
    if (ids.length < 2) {
      continue;
    }
    const members = ids.map((id) => byId.get(id)).filter((a): a is MediaAsset => Boolean(a));
    groups.push(buildGroup('near', members, ctx));
  }

  return groups.sort((a, b) => (b.reclaimableBytes ?? 0) - (a.reclaimableBytes ?? 0));
}
