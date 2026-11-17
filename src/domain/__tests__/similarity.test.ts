import { analysisMap, BASE_TIME, makeAnalysis, makeAsset } from '@/test-utils/fixtures';

import { pairKey } from '../hash';
import { assessBestShot } from '../quality';
import {
  classifySequence,
  evidenceFor,
  FEATURE_PRINT_THRESHOLDS,
  groupSimilarPhotos,
  HAMMING_THRESHOLDS,
  isSimilarPair,
  MAX_RELEVANT_DISTANCE,
  pairsNeedingDistance,
  similarityCandidates,
  SIMILAR_WINDOW_MS,
} from '../similarity';

describe('isSimilarPair thresholds', () => {
  it('uses the revision-specific feature print cut-off when a distance exists', () => {
    const { rev1, rev2 } = FEATURE_PRINT_THRESHOLDS.balanced;
    expect(isSimilarPair({ hamming: 60, distance: rev2, revision: 2 }, 'balanced')).toBe(true);
    expect(isSimilarPair({ hamming: 0, distance: rev2 + 0.01, revision: 2 }, 'balanced')).toBe(false);
    expect(isSimilarPair({ hamming: null, distance: rev1, revision: 1 }, 'balanced')).toBe(true);
    expect(isSimilarPair({ hamming: null, distance: rev1 + 1, revision: 1 }, 'balanced')).toBe(false);
  });

  it('falls back to dHash when no feature print distance is available', () => {
    expect(isSimilarPair({ hamming: HAMMING_THRESHOLDS.strict, distance: null, revision: null }, 'strict')).toBe(true);
    expect(isSimilarPair({ hamming: HAMMING_THRESHOLDS.strict + 1, distance: null, revision: null }, 'strict')).toBe(false);
    expect(isSimilarPair({ hamming: null, distance: null, revision: null }, 'loose')).toBe(false);
  });

  it('gets more permissive from strict to loose', () => {
    const evidence = { hamming: null, distance: 0.45, revision: 2 };
    expect(isSimilarPair(evidence, 'strict')).toBe(false);
    expect(isSimilarPair(evidence, 'balanced')).toBe(true);
    expect(isSimilarPair(evidence, 'loose')).toBe(true);
  });
});

describe('similarityCandidates', () => {
  it('only pairs photos taken within the time window with the same orientation and kind', () => {
    const assets = [
      makeAsset('a'),
      makeAsset('b', { creationTime: BASE_TIME + 60_000 }),
      makeAsset('portrait', { creationTime: BASE_TIME + 61_000, width: 3024, height: 4032 }),
      makeAsset('shot', { creationTime: BASE_TIME + 62_000, isScreenshot: true }),
      makeAsset('late', { creationTime: BASE_TIME + SIMILAR_WINDOW_MS + 120_000 }),
      makeAsset('video', { creationTime: BASE_TIME + 1000, mediaType: 'video' }),
    ];
    expect(similarityCandidates(assets)).toEqual([['a', 'b']]);
  });
});

describe('groupSimilarPhotos', () => {
  it('groups a burst, ignores outliers and suggests a best shot only with a measured reason', () => {
    const assets = [
      makeAsset('a'),
      makeAsset('b', { creationTime: BASE_TIME + 10_000 }),
      makeAsset('c', { creationTime: BASE_TIME + 20_000 }),
      makeAsset('far', { creationTime: BASE_TIME + 30_000 }),
    ];
    const analyses = analysisMap(
      makeAnalysis('a', { dhash: '0000000000000000', sharpnessMaxTile: 100 }),
      makeAnalysis('b', { dhash: '00000000000000ff', sharpnessMaxTile: 400 }),
      makeAnalysis('c', { dhash: '000000000000000f', sharpnessMaxTile: 120 }),
      makeAnalysis('far', { dhash: 'ffffffffffffffff' }),
    );
    const groups = groupSimilarPhotos(assets, analyses, new Map(), 'balanced');
    expect(groups).toHaveLength(1);
    expect(groups[0]?.assetIds).toEqual(['a', 'b', 'c']);
    expect(groups[0]?.suggestion).toEqual({ assetId: 'b', signals: ['sharper'] });
  });

  it('prefers feature print distances over dHash when both photos have prints', () => {
    const assets = [makeAsset('a'), makeAsset('b', { creationTime: BASE_TIME + 5000 })];
    const analyses = analysisMap(
      makeAnalysis('a', { dhash: '0000000000000000', printRevision: 2, hasFeaturePrint: true }),
      makeAnalysis('b', { dhash: '0000000000000000', printRevision: 2, hasFeaturePrint: true }),
    );
    const far = new Map([[pairKey('a', 'b'), 0.9]]);
    expect(groupSimilarPhotos(assets, analyses, far, 'loose')).toEqual([]);
    expect(pairsNeedingDistance(assets, analyses, new Set())).toEqual([['a', 'b']]);
    expect(pairsNeedingDistance(assets, analyses, new Set([pairKey('a', 'b')]))).toEqual([]);
  });

  it('treats a printed pair with no stored distance as far apart, so only near distances need loading', () => {
    const assets = [makeAsset('a'), makeAsset('b', { creationTime: BASE_TIME + 5000 })];
    const printed = analysisMap(
      makeAnalysis('a', { dhash: '0000000000000000', printRevision: 2, hasFeaturePrint: true }),
      makeAnalysis('b', { dhash: '0000000000000000', printRevision: 2, hasFeaturePrint: true }),
    );
    expect(evidenceFor('a', 'b', printed, new Map()).distance).toBe(Number.POSITIVE_INFINITY);
    expect(groupSimilarPhotos(assets, printed, new Map(), 'loose')).toEqual([]);
    // Different print revisions cannot be compared, so dHash still decides.
    const mixed = analysisMap(
      makeAnalysis('a', { dhash: '0000000000000000', printRevision: 1, hasFeaturePrint: true }),
      makeAnalysis('b', { dhash: '0000000000000000', printRevision: 2, hasFeaturePrint: true }),
    );
    expect(groupSimilarPhotos(assets, mixed, new Map(), 'strict')).toHaveLength(1);
    expect(MAX_RELEVANT_DISTANCE).toBe(FEATURE_PRINT_THRESHOLDS.loose.rev1);
  });

  it('labels rapid sequences as bursts and slower runs as similar', () => {
    const burst = [makeAsset('a'), makeAsset('b', { creationTime: BASE_TIME + 800 }), makeAsset('c', { creationTime: BASE_TIME + 1900 })];
    const slow = [makeAsset('a'), makeAsset('b', { creationTime: BASE_TIME + 800 }), makeAsset('c', { creationTime: BASE_TIME + 9000 })];
    expect(classifySequence(burst)).toBe('burst');
    expect(classifySequence(slow)).toBe('similar');
    const analyses = analysisMap(makeAnalysis('a'), makeAnalysis('b'), makeAnalysis('c'));
    expect(groupSimilarPhotos(burst, analyses, new Map(), 'balanced')[0]?.kind).toBe('burst');
    expect(groupSimilarPhotos(slow, analyses, new Map(), 'balanced')[0]?.kind).toBe('similar');
  });
});

describe('assessBestShot', () => {
  it('returns null when no photo clearly wins', () => {
    const members = [makeAsset('a'), makeAsset('b')];
    const analyses = analysisMap(
      makeAnalysis('a', { sharpnessMaxTile: 300 }),
      makeAnalysis('b', { sharpnessMaxTile: 320 }),
    );
    expect(assessBestShot(members, analyses)).toBeNull();
  });

  it('names resolution and exposure when they clearly differ', () => {
    const members = [makeAsset('a', { width: 8000, height: 6000 }), makeAsset('b')];
    const analyses = analysisMap(
      makeAnalysis('a', { meanLuma: 0.5 }),
      makeAnalysis('b', { meanLuma: 0.9, brightClip: 0.2 }),
    );
    expect(assessBestShot(members, analyses)).toEqual({
      assetId: 'a',
      signals: ['higherResolution', 'betterExposure'],
    });
  });

  it('does not claim "sharper" when any member was never measured', () => {
    const members = [makeAsset('a'), makeAsset('b')];
    const analyses = analysisMap(makeAnalysis('a', { sharpnessMaxTile: 900 }));
    expect(assessBestShot(members, analyses)).toBeNull();
  });
});
