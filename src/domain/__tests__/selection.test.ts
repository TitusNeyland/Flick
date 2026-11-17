import {
  othersForReview,
  partitionForDeletion,
  selectAllEligible,
  toggleSelection,
} from '../selection';

const protectedIds = new Set(['p']);

describe('batch selection', () => {
  it('Select all for deletion never includes protected photos', () => {
    expect(selectAllEligible(['a', 'p', 'b', 'a'], 'delete', protectedIds)).toEqual(['a', 'b']);
  });

  it('Select all for other intents includes everything visible once', () => {
    expect(selectAllEligible(['a', 'p', 'a'], 'collect', protectedIds)).toEqual(['a', 'p']);
    expect(selectAllEligible(['a', 'p'], 'keep', protectedIds)).toEqual(['a', 'p']);
  });

  it('toggles without mutating the previous selection', () => {
    const start = new Set(['a']);
    const added = toggleSelection(start, 'b');
    const removed = toggleSelection(added, 'a');
    expect([...start]).toEqual(['a']);
    expect([...added].sort()).toEqual(['a', 'b']);
    expect([...removed]).toEqual(['b']);
  });
});

describe('protected exclusion at deletion time', () => {
  it('holds protected photos back unless explicitly overridden', () => {
    expect(partitionForDeletion(['a', 'p', 'a'], protectedIds, false)).toEqual({
      deletable: ['a'],
      protectedBlocked: ['p'],
    });
    expect(partitionForDeletion(['a', 'p'], protectedIds, true)).toEqual({
      deletable: ['a', 'p'],
      protectedBlocked: [],
    });
  });

  it('"Keep selected, review others" skips keepers and shielded photos', () => {
    expect(othersForReview(['k', 'a', 'f', 'b'], new Set(['k']), new Set(['f']), false)).toEqual({
      toMark: ['a', 'b'],
      skipped: ['f'],
    });
    expect(othersForReview(['k', 'f'], new Set(['k']), new Set(['f']), true)).toEqual({
      toMark: ['f'],
      skipped: [],
    });
  });
});
