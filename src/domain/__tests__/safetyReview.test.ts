import { BASE_TIME, makeAsset } from '@/test-utils/fixtures';

import { findRescueCandidates, hasStrongRescueSignal, type RescueContext } from '../memoryRescue';
import { dayKey } from '../timeline';

function ctx(overrides: Partial<RescueContext> = {}): RescueContext {
  const assets = [
    makeAsset('doc'),
    makeAsset('shot', { isScreenshot: true }),
    makeAsset('alb'),
    makeAsset('winner'),
    makeAsset('plain'),
  ];
  return {
    assetsById: new Map(assets.map((a) => [a.id, a])),
    protectedIds: new Set(),
    collectionNamesByAsset: new Map(),
    rescuedIds: new Set(),
    dayCounts: new Map([[dayKey(BASE_TIME), 10]]),
    ...overrides,
  };
}

describe('Before You Delete safety review', () => {
  it('surfaces Smart Keep Rule findings and Showdown keepers with explainable reasons', () => {
    const candidates = findRescueCandidates(
      ['doc', 'shot', 'alb', 'winner', 'plain'],
      ctx({
        keepReasons: new Map([
          ['doc', [{ kind: 'document', confidence: 0.9 }]],
          ['shot', [{ kind: 'textScreenshot', characters: 120 }]],
          ['alb', [{ kind: 'album', title: 'Family' }]],
        ]),
        showdownKeeperIds: new Set(['winner']),
      }),
    );
    expect(candidates.map((c) => c.assetId)).toEqual(['doc', 'alb', 'winner', 'shot']);
    expect(candidates.find((c) => c.assetId === 'alb')?.reasons).toEqual([{ kind: 'album', title: 'Family' }]);
    expect(candidates.find((c) => c.assetId === 'shot')?.reasons).toEqual([{ kind: 'textScreenshot' }]);
    expect(candidates.find((c) => c.assetId === 'winner')?.reasons).toEqual([{ kind: 'showdownKeeper' }]);
    expect(hasStrongRescueSignal(candidates)).toBe(true);
  });

  it('ignores rule findings that only protect (those are handled by the deletion partition)', () => {
    const candidates = findRescueCandidates(
      ['plain'],
      ctx({ keepReasons: new Map([['plain', [{ kind: 'favorite' }, { kind: 'manual' }]]]) }),
    );
    expect(candidates).toEqual([]);
  });
});
