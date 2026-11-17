import { makeAsset } from '@/test-utils/fixtures';

import { buildHistoryEntry, emptyActivity, findRemovedAssets, reconcileDeletion } from '../history';

describe('removal reconciliation', () => {
  it('splits a batch into what the OS removed and what is still in the library', async () => {
    const remaining = new Set(['b']);
    const result = await reconcileDeletion(['a', 'b', 'c', 'a'], async (id) => remaining.has(id));
    expect(result).toEqual({ deletedIds: ['a', 'c'], remainingIds: ['b'] });
  });

  it('finds index rows that a complete scan no longer saw', () => {
    expect(findRemovedAssets(['a', 'b', 'c'], new Set(['a', 'c']))).toEqual(['b']);
    expect(findRemovedAssets([], new Set(['a']))).toEqual([]);
  });
});

describe('buildHistoryEntry', () => {
  it('records only what was actually deleted, with measured sizes', () => {
    const assetsById = new Map([
      ['a', makeAsset('a', { fileSize: 100, pairedVideoSize: 50 })],
      ['b', makeAsset('b', { fileSize: null })],
      ['c', makeAsset('c', { fileSize: 999 })],
    ]);
    const activity = { ...emptyActivity(5), reviewed: 10, kept: 7, sourceTitles: ['Duplicates'] };
    const entry = buildHistoryEntry({
      id: 'h1',
      now: 99,
      activity,
      selectedCount: 3,
      result: { status: 'partial', deletedIds: ['a', 'b'], remainingIds: ['c'] },
      assetsById,
    });
    expect(entry).toEqual({
      id: 'h1',
      createdAt: 99,
      startedAt: 5,
      sources: ['Duplicates'],
      reviewed: 10,
      kept: 7,
      selected: 3,
      deleted: 2,
      failed: 1,
      bytesRemoved: 150,
      unsized: 1,
      status: 'partial',
      deletedIds: ['a', 'b'],
    });
  });
});
