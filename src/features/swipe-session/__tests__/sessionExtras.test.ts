import { MAX_KEPT_IDS } from '@/domain/history';
import { makePhoto } from '@/test-utils/fixtures';
import { ALL_PHOTOS_ID } from '@/utils/constants';

import { initialSessionState, sessionReducer, type SessionAction, type SessionState } from '../sessionReducer';

function run(state: SessionState, ...actions: SessionAction[]): SessionState {
  return actions.reduce(sessionReducer, state);
}

function withQueue(ids: string[]): SessionState {
  return run(initialSessionState, {
    type: 'SET_QUEUE',
    queue: ids.map((id) => makePhoto(id)),
    hasNextPage: false,
    totalCount: ids.length,
  });
}

describe('skip', () => {
  it('moves the top card to the back without recording a decision', () => {
    const state = sessionReducer(withQueue(['a', 'b', 'c']), { type: 'SKIP', photoId: 'a' });
    expect(state.queue.map((p) => p.id)).toEqual(['b', 'c', 'a']);
    expect(state.decisions).toEqual({});
    expect(state.collectionProgress[ALL_PHOTOS_ID]).toBeUndefined();
    expect(state.activity.reviewed).toBe(0);
  });

  it('is a no-op for a stale id or a single remaining card', () => {
    const start = withQueue(['a', 'b']);
    expect(sessionReducer(start, { type: 'SKIP', photoId: 'b' })).toBe(start);
    const single = withQueue(['a']);
    expect(sessionReducer(single, { type: 'SKIP', photoId: 'a' })).toBe(single);
  });
});

describe('kept ids for Keeper Studio', () => {
  it('tracks keeps from swipes, batch marks and review changes, and forgets them on undo', () => {
    let state = run(
      withQueue(['a', 'b', 'c']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'delete' },
      { type: 'MARK_MANY', assets: [makePhoto('c')], action: 'keep', sourceTitle: 'x' },
    );
    expect(state.activity.keptIds).toEqual(['a', 'c']);

    state = sessionReducer(state, { type: 'REMOVE_PENDING', assetId: 'b' });
    expect(state.activity.keptIds).toEqual(['a', 'c', 'b']);

    // Re-marking a kept photo for deletion drops it from the keepers.
    state = sessionReducer(state, { type: 'MARK_MANY', assets: [makePhoto('c')], action: 'delete', sourceTitle: 'x' });
    expect(state.activity.keptIds).toEqual(['a', 'b']);

    state = sessionReducer(state, { type: 'KEEP_ALL_PENDING' });
    expect(state.activity.keptIds).toEqual(['a', 'b', 'c']);

    state = sessionReducer(state, { type: 'ASSETS_GONE', assetIds: ['b'] });
    expect(state.activity.keptIds).toEqual(['a', 'c']);

    state = sessionReducer(state, { type: 'RESET_ACTIVITY', now: 5 });
    expect(state.activity.keptIds).toEqual([]);
  });

  it('undo removes a kept photo from the keepers', () => {
    const state = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'UNDO' },
    );
    expect(state.activity.keptIds).toEqual([]);
  });

  it('is bounded', () => {
    let state = withQueue([]);
    const many = Array.from({ length: MAX_KEPT_IDS + 20 }, (_, i) => makePhoto(`k${i}`));
    state = sessionReducer(state, { type: 'MARK_MANY', assets: many, action: 'keep', sourceTitle: 'x' });
    expect(state.activity.keptIds).toHaveLength(MAX_KEPT_IDS);
    expect(state.activity.keptIds[0]).toBe('k20');
  });
});

describe('unmark', () => {
  it('returns photos to undecided and unwinds progress, undo history and counters', () => {
    const marked = run(
      withQueue(['a', 'b', 'c']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'delete' },
    );
    const state = sessionReducer(marked, { type: 'UNMARK_MANY', assetIds: ['a', 'b', 'never-decided'] });
    expect(state.decisions).toEqual({});
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual([]);
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.resumeAfterId).toBeUndefined();
    expect(state.undoStacks[ALL_PHOTOS_ID]).toEqual([]);
    expect(state.activity).toMatchObject({ reviewed: 0, kept: 0, markedForDeletion: 0, keptIds: [] });
    // Unmarking ids with no decision changes nothing.
    expect(sessionReducer(state, { type: 'UNMARK_MANY', assetIds: ['zzz'] })).toBe(state);
  });
});
