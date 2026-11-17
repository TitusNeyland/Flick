import { BASE_TIME, makeAsset } from '@/test-utils/fixtures';

import { goalProgress, isGoalComplete } from '../goals';
import {
  BUSY_DAY_THRESHOLD,
  findRescueCandidates,
  hasStrongRescueSignal,
  type RescueContext,
} from '../memoryRescue';
import { dayKey } from '../timeline';
import type { CleanupGoal } from '../types';

function rescueCtx(overrides: Partial<RescueContext> = {}): RescueContext {
  const assets = [
    makeAsset('fav', { isFavorite: true }),
    makeAsset('plain'),
    makeAsset('shot', { isScreenshot: true }),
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

describe('Memory Rescue', () => {
  it('explains every candidate with verifiable reasons and ranks the strongest first', () => {
    const candidates = findRescueCandidates(
      ['plain', 'fav', 'shot'],
      rescueCtx({ collectionNamesByAsset: new Map([['plain', ['Trip']]]) }),
    );
    expect(candidates).toEqual([
      { assetId: 'fav', reasons: [{ kind: 'favorite' }] },
      { assetId: 'plain', reasons: [{ kind: 'collection', name: 'Trip' }] },
    ]);
    expect(hasStrongRescueSignal(candidates)).toBe(true);
  });

  it('flags the last photos from a day when the whole day is being deleted', () => {
    const day = dayKey(BASE_TIME);
    const candidates = findRescueCandidates(['plain'], rescueCtx({ dayCounts: new Map([[day, 1]]) }));
    expect(candidates[0]?.reasons).toEqual([{ kind: 'lastFromDay', day }]);
  });

  it('treats a busy day alone as a weak signal', () => {
    const day = dayKey(BASE_TIME);
    const candidates = findRescueCandidates(
      ['plain'],
      rescueCtx({ dayCounts: new Map([[day, BUSY_DAY_THRESHOLD]]) }),
    );
    expect(candidates[0]?.reasons).toEqual([{ kind: 'busyDay', day, count: BUSY_DAY_THRESHOLD }]);
    expect(hasStrongRescueSignal(candidates)).toBe(false);
  });

  it('returns nothing when no reason applies', () => {
    expect(findRescueCandidates(['plain', 'shot'], rescueCtx())).toEqual([]);
  });
});

describe('goals', () => {
  const goal: CleanupGoal = {
    id: 'g',
    kind: 'review',
    target: 100,
    baseline: 40,
    progress: 0,
    createdAt: 0,
    completedAt: null,
  };

  it('measures growth since the goal was created and clamps to the target', () => {
    expect(goalProgress(goal, { reviewed: 90, screenshotsMarked: 0 })).toBe(50);
    expect(goalProgress(goal, { reviewed: 10, screenshotsMarked: 0 })).toBe(0);
    expect(isGoalComplete(goal, { reviewed: 200, screenshotsMarked: 0 })).toBe(true);
  });
});
