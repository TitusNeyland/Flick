const NIBBLE_BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

/** Hamming distance between two equal-length hex hashes (64-bit dHash = 16 hex chars). */
export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) {
    return a.length * 4;
  }
  let distance = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = parseInt(a.charAt(i), 16) ^ parseInt(b.charAt(i), 16);
    distance += NIBBLE_BITS[x] ?? 0;
  }
  return distance;
}

function djb2(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Identity for a set of assets that does not depend on discovery order. */
export function stableGroupId(prefix: string, assetIds: readonly string[]): string {
  const sorted = [...new Set(assetIds)].sort();
  return `${prefix}:${sorted.length}:${djb2(sorted.join('|'))}`;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export class UnionFind {
  private parent = new Map<string, string>();

  find(id: string): string {
    let root = this.parent.get(id) ?? id;
    if (root === id) {
      if (!this.parent.has(id)) {
        this.parent.set(id, id);
      }
      return id;
    }
    root = this.find(root);
    this.parent.set(id, root);
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) {
      this.parent.set(rb, ra);
    }
  }

  groups(): string[][] {
    const byRoot = new Map<string, string[]>();
    for (const id of this.parent.keys()) {
      const root = this.find(id);
      const list = byRoot.get(root);
      if (list) {
        list.push(id);
      } else {
        byRoot.set(root, [id]);
      }
    }
    return [...byRoot.values()];
  }
}
