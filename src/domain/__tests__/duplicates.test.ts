import { analysisMap, BASE_TIME, makeAnalysis, makeAsset } from '@/test-utils/fixtures';

import { findDuplicateGroups, hashCandidates, suggestKeeper } from '../duplicates';
import { hammingHex, stableGroupId } from '../hash';

const noCtx = { protectedIds: new Set<string>(), collectionAssetIds: new Set<string>() };

describe('hash helpers', () => {
  it('measures Hamming distance between hex hashes', () => {
    expect(hammingHex('0000000000000000', '0000000000000000')).toBe(0);
    expect(hammingHex('0000000000000000', '0000000000000001')).toBe(1);
    expect(hammingHex('0000000000000000', '000000000000000f')).toBe(4);
    expect(hammingHex('00', '0000')).toBe(8);
  });

  it('gives a group the same identity regardless of discovery order', () => {
    expect(stableGroupId('dup', ['b', 'a', 'c'])).toBe(stableGroupId('dup', ['c', 'b', 'a', 'a']));
    expect(stableGroupId('dup', ['a', 'b'])).not.toBe(stableGroupId('dup', ['a', 'c']));
  });
});

describe('findDuplicateGroups', () => {
  it('groups byte-identical files as exact and keeps them out of near groups', () => {
    const assets = [makeAsset('a'), makeAsset('b'), makeAsset('c')];
    const analyses = analysisMap(
      makeAnalysis('a', { contentHash: 'h1', hashStatus: 'ok' }),
      makeAnalysis('b', { contentHash: 'h1', hashStatus: 'ok' }),
      makeAnalysis('c', { contentHash: 'h2', hashStatus: 'ok', dhash: 'ffffffffffffffff' }),
    );
    const groups = findDuplicateGroups(assets, analyses, noCtx);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ kind: 'exact', assetIds: ['a', 'b'] });
  });

  it('groups near-identical photos only when dimensions match and dHash is within 3 bits', () => {
    const assets = [
      makeAsset('a'),
      makeAsset('b', { creationTime: BASE_TIME + 1 }),
      makeAsset('c', { width: 3024, height: 4032 }),
      makeAsset('d', { creationTime: BASE_TIME + 2 }),
    ];
    const analyses = analysisMap(
      makeAnalysis('a', { dhash: 'a0a0a0a0a0a0a0a0' }),
      makeAnalysis('b', { dhash: 'a0a0a0a0a0a0a0a7' }),
      makeAnalysis('c', { dhash: 'a0a0a0a0a0a0a0a0' }),
      makeAnalysis('d', { dhash: '5f5f5f5f5f5f5f5f' }),
    );
    const groups = findDuplicateGroups(assets, analyses, noCtx);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.kind).toBe('near');
    expect(groups[0]?.assetIds).toEqual(['a', 'b']);
  });

  it('never mixes screenshots and camera photos', () => {
    const assets = [makeAsset('a'), makeAsset('b', { isScreenshot: true })];
    const analyses = analysisMap(makeAnalysis('a'), makeAnalysis('b'));
    expect(findDuplicateGroups(assets, analyses, noCtx)).toEqual([]);
  });

  it('keeps the same group id when the scan finds members in a different order', () => {
    const analyses = analysisMap(
      makeAnalysis('a', { contentHash: 'h' }),
      makeAnalysis('b', { contentHash: 'h' }),
    );
    const first = findDuplicateGroups([makeAsset('a'), makeAsset('b')], analyses, noCtx);
    const second = findDuplicateGroups([makeAsset('b'), makeAsset('a')], analyses, noCtx);
    expect(first[0]?.id).toBe(second[0]?.id);
  });

  it('reports reclaimable bytes only when every non-keeper is measured', () => {
    const analyses = analysisMap(
      makeAnalysis('a', { contentHash: 'h' }),
      makeAnalysis('b', { contentHash: 'h' }),
      makeAnalysis('c', { contentHash: 'h' }),
    );
    const sized = findDuplicateGroups(
      [makeAsset('a', { fileSize: 300 }), makeAsset('b', { fileSize: 100 }), makeAsset('c', { fileSize: 100 })],
      analyses,
      noCtx,
    );
    expect(sized[0]).toMatchObject({ suggestedKeeperId: 'a', reclaimableBytes: 200 });

    const unsized = findDuplicateGroups(
      [makeAsset('a', { fileSize: 300 }), makeAsset('b', { fileSize: null }), makeAsset('c', { fileSize: 100 })],
      analyses,
      noCtx,
    );
    expect(unsized[0]?.reclaimableBytes).toBeNull();
  });
});

describe('suggestKeeper', () => {
  const members = [
    makeAsset('big', { width: 8000, height: 6000 }),
    makeAsset('fav', { isFavorite: true }),
    makeAsset('col'),
    makeAsset('prot'),
  ];

  it('prefers protected, then favorite, then collection, then pixels', () => {
    expect(
      suggestKeeper(members, { protectedIds: new Set(['prot']), collectionAssetIds: new Set(['col']) }),
    ).toBe('prot');
    expect(suggestKeeper(members, { protectedIds: new Set(), collectionAssetIds: new Set(['col']) })).toBe('fav');
    expect(
      suggestKeeper(members.filter((m) => m.id !== 'fav'), {
        protectedIds: new Set(),
        collectionAssetIds: new Set(['col']),
      }),
    ).toBe('col');
    expect(suggestKeeper([members[0]!, members[2]!], noCtx)).toBe('big');
  });

  it('falls back to the older capture when everything else ties', () => {
    const older = makeAsset('z', { creationTime: BASE_TIME - 1000 });
    expect(suggestKeeper([makeAsset('a'), older], noCtx)).toBe('z');
  });
});

describe('hashCandidates', () => {
  it('only hashes photos that share dimensions and byte size and are not hashed yet', () => {
    const assets = [
      makeAsset('a', { fileSize: 10 }),
      makeAsset('b', { fileSize: 10 }),
      makeAsset('c', { fileSize: 11 }),
      makeAsset('d', { fileSize: 10, mediaType: 'video' }),
      makeAsset('e', { fileSize: 10 }),
    ];
    const analyses = analysisMap(makeAnalysis('e', { hashStatus: 'ok', contentHash: 'x' }));
    expect(hashCandidates(assets, analyses).sort()).toEqual(['a', 'b']);
  });
});
