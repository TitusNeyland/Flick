import { makeAsset } from '@/test-utils/fixtures';

import { buildRecipeQueue, lastWeekendRange, type RecipeContext } from '../recipes';
import { buildSuggestions, busiestUnreviewedMonth } from '../suggestions';
import type { DuplicateGroup, MediaAsset } from '../types';

const DAY = 86_400_000;
const NOW = new Date(2025, 2, 12, 12, 0, 0).getTime(); // Wednesday

function ctx(assets: MediaAsset[], overrides: Partial<RecipeContext> = {}): RecipeContext {
  return {
    assets,
    decidedIds: new Set(),
    protectedIds: new Set(),
    duplicateGroups: [],
    now: NOW,
    ...overrides,
  };
}

describe('buildRecipeQueue', () => {
  it('never includes protected or already-reviewed items', () => {
    const assets = [
      makeAsset('a', { isScreenshot: true, creationTime: NOW - 40 * DAY }),
      makeAsset('b', { isScreenshot: true, creationTime: NOW - 40 * DAY }),
      makeAsset('c', { isScreenshot: true, creationTime: NOW - 40 * DAY }),
    ];
    const queue = buildRecipeQueue(
      'screenshot-sweep',
      {},
      ctx(assets, { protectedIds: new Set(['a']), decidedIds: new Set(['b']) }),
    );
    expect(queue.assets.map((a) => a.id)).toEqual(['c']);
  });

  it('Screenshot Sweep keeps only screenshots older than the cut-off, oldest first', () => {
    const assets = [
      makeAsset('recent', { isScreenshot: true, creationTime: NOW - 5 * DAY }),
      makeAsset('old', { isScreenshot: true, creationTime: NOW - 45 * DAY }),
      makeAsset('older', { isScreenshot: true, creationTime: NOW - 90 * DAY }),
      makeAsset('photo', { creationTime: NOW - 90 * DAY }),
    ];
    const queue = buildRecipeQueue('screenshot-sweep', { olderThanDays: 30 }, ctx(assets));
    expect(queue.assets.map((a) => a.id)).toEqual(['older', 'old']);
  });

  it('Big File Hunt sorts by measured size and falls back to video length when unmeasured', () => {
    const sized = [makeAsset('s', { fileSize: 10 }), makeAsset('l', { fileSize: 900 })];
    expect(buildRecipeQueue('big-file-hunt', {}, ctx(sized))).toEqual({
      assets: [sized[1], sized[0]],
      sizeBased: true,
    });

    const unsized = [
      makeAsset('p', { fileSize: null }),
      makeAsset('v1', { fileSize: null, mediaType: 'video', duration: 10 }),
      makeAsset('v2', { fileSize: null, mediaType: 'video', duration: 90 }),
    ];
    const fallback = buildRecipeQueue('big-file-hunt', {}, ctx(unsized));
    expect(fallback.sizeBased).toBe(false);
    expect(fallback.assets.map((a) => a.id)).toEqual(['v2', 'v1']);
  });

  it('Duplicate Detox includes every extra copy but never the keeper', () => {
    const group: DuplicateGroup = {
      id: 'g',
      kind: 'exact',
      assetIds: ['a', 'b', 'c'],
      suggestedKeeperId: 'b',
      reclaimableBytes: 0,
    };
    const assets = ['a', 'b', 'c', 'd'].map((id) => makeAsset(id));
    const queue = buildRecipeQueue('duplicate-detox', {}, ctx(assets, { duplicateGroups: [group] }));
    expect(queue.assets.map((a) => a.id)).toEqual(['a', 'c']);
  });

  it('Weekend Cleanup and Old Memories filter by capture date', () => {
    const range = lastWeekendRange(NOW);
    const assets = [
      makeAsset('sat', { creationTime: range.start + 3600_000 }),
      makeAsset('sun', { creationTime: range.end - 3600_000 }),
      makeAsset('mon', { creationTime: range.end + 3600_000 }),
      makeAsset('2019-jul', { creationTime: new Date(2019, 6, 4).getTime() }),
      makeAsset('2019-dec', { creationTime: new Date(2019, 11, 25).getTime() }),
    ];
    expect(buildRecipeQueue('weekend-cleanup', { range }, ctx(assets)).assets.map((a) => a.id)).toEqual([
      'sat',
      'sun',
    ]);
    expect(buildRecipeQueue('weekend-cleanup', {}, ctx(assets)).assets).toEqual([]);
    expect(buildRecipeQueue('old-memories', { year: 2019 }, ctx(assets)).assets).toHaveLength(2);
    expect(
      buildRecipeQueue('old-memories', { year: 2019, month: 11 }, ctx(assets)).assets.map((a) => a.id),
    ).toEqual(['2019-dec']);
  });

  it('One-Minute Cleanup caps at 25 and skips favorites', () => {
    const assets = Array.from({ length: 40 }, (_, i) =>
      makeAsset(`p${i}`, { creationTime: NOW - i * DAY, isFavorite: i === 0 }),
    );
    const queue = buildRecipeQueue('one-minute', {}, ctx(assets));
    expect(queue.assets).toHaveLength(25);
    expect(queue.assets[0]?.id).toBe('p1');
  });
});

describe('lastWeekendRange', () => {
  it('spans Saturday 00:00 to Sunday 23:59:59.999', () => {
    const { start, end } = lastWeekendRange(NOW);
    expect(new Date(start).getDay()).toBe(6);
    expect(new Date(start).getHours()).toBe(0);
    expect(new Date(end).getDay()).toBe(0);
    expect(new Date(end).getHours()).toBe(23);
    expect(start).toBeLessThan(NOW);
  });
});

describe('suggestions', () => {
  it('suggests nothing for an empty library', () => {
    expect(buildSuggestions(ctx([]))).toEqual([]);
  });

  it('only suggests recipes that would produce a non-empty session, with exact counts', () => {
    const assets = [
      makeAsset('s1', { isScreenshot: true, creationTime: NOW - 40 * DAY, fileSize: 100 }),
      makeAsset('s2', { isScreenshot: true, creationTime: NOW - 50 * DAY, fileSize: 200 }),
    ];
    const suggestions = buildSuggestions(ctx(assets));
    const screenshots = suggestions.find((s) => s.id === 'screenshots');
    expect(screenshots).toMatchObject({ count: 2, bytes: 300 });
    expect(suggestions.find((s) => s.id === 'duplicates')).toBeUndefined();
  });

  it('finds the busiest unreviewed month only when it has enough items', () => {
    const july = (i: number) => makeAsset(`j${i}`, { creationTime: new Date(2024, 6, 1 + i).getTime() });
    expect(busiestUnreviewedMonth(ctx(Array.from({ length: 5 }, (_, i) => july(i))))).toBeNull();
    expect(busiestUnreviewedMonth(ctx(Array.from({ length: 14 }, (_, i) => july(i))))).toEqual({
      year: 2024,
      month: 6,
      count: 14,
    });
  });
});
