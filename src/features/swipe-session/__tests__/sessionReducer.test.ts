import { makePhoto } from '@/test-utils/fixtures';
import { ALL_PHOTOS_ID, MAX_CUSTOM_SOURCES } from '@/utils/constants';

import {
  initialSessionState,
  sessionReducer,
  toPersisted,
  type SessionAction,
  type SessionState,
} from '../sessionReducer';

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

describe('swipe transitions', () => {
  it('records a decision, advances the queue and tracks progress', () => {
    const start = withQueue(['a', 'b', 'c']);
    const next = sessionReducer(start, { type: 'DECIDE', photo: makePhoto('a'), action: 'delete', now: 10 });

    expect(next.decisions).toEqual({ a: 'delete' });
    expect(next.queue.map((p) => p.id)).toEqual(['b', 'c']);
    expect(next.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual(['a']);
    expect(next.activity).toMatchObject({ reviewed: 1, kept: 0, markedForDeletion: 1, startedAt: 10 });
  });

  it('ignores a decision for anything other than the top card', () => {
    const start = withQueue(['a', 'b']);
    const next = sessionReducer(start, { type: 'DECIDE', photo: makePhoto('b'), action: 'keep' });
    expect(next).toBe(start);
  });

  it('never double-counts the same photo', () => {
    const start = withQueue(['a']);
    const once = sessionReducer(start, { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' });
    const again = sessionReducer(
      { ...once, queue: [makePhoto('a')] },
      { type: 'DECIDE', photo: makePhoto('a'), action: 'delete' },
    );
    expect(again.decisions.a).toBe('keep');
    expect(again.activity.reviewed).toBe(1);
  });
});

describe('undo', () => {
  it('restores the photo to the top of the queue and clears its decision', () => {
    const state = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'delete' },
      { type: 'UNDO' },
    );
    expect(state.queue.map((p) => p.id)).toEqual(['a', 'b']);
    expect(state.decisions.a).toBeUndefined();
    expect(state.lastIncoming).toBe('delete');
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual([]);
    expect(state.activity).toMatchObject({ reviewed: 0, markedForDeletion: 0 });
  });

  it('undoes in reverse order and stops when the stack is empty', () => {
    const state = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'delete' },
      { type: 'UNDO' },
    );
    expect(state.queue[0]?.id).toBe('b');
    expect(state.decisions).toEqual({ a: 'keep' });

    const drained = run(state, { type: 'UNDO' }, { type: 'UNDO' });
    expect(drained.queue.map((p) => p.id)).toEqual(['a', 'b']);
    expect(drained.decisions).toEqual({});
  });

  it('keeps undo stacks separate per source', () => {
    const state = run(
      withQueue(['a']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'SELECT_COLLECTION', collectionId: 'screenshots' },
      { type: 'UNDO' },
    );
    expect(state.decisions.a).toBe('keep');
  });
});

describe('batch marking and review', () => {
  it('marks many items and removes them from the queue', () => {
    const state = run(withQueue(['a', 'b', 'c']), {
      type: 'MARK_MANY',
      assets: [makePhoto('a'), makePhoto('c')],
      action: 'delete',
      sourceTitle: 'Duplicates',
    });
    expect(state.decisions).toEqual({ a: 'delete', c: 'delete' });
    expect(state.queue.map((p) => p.id)).toEqual(['b']);
    expect(state.activity.sourceTitles).toEqual(['Duplicates']);
    expect(state.activity.markedForDeletion).toBe(2);
  });

  it('REMOVE_PENDING keeps an item and KEEP_ALL_PENDING clears every deletion', () => {
    const marked = run(withQueue([]), {
      type: 'MARK_MANY',
      assets: [makePhoto('a'), makePhoto('b')],
      action: 'delete',
      sourceTitle: 'x',
    });
    const one = sessionReducer(marked, { type: 'REMOVE_PENDING', assetId: 'a' });
    expect(one.decisions).toEqual({ a: 'keep', b: 'delete' });
    const all = sessionReducer(one, { type: 'KEEP_ALL_PENDING' });
    expect(Object.values(all.decisions).every((value) => value === 'keep')).toBe(true);
  });
});

describe('removal reconciliation', () => {
  it('purges deleted assets from decisions, progress, undo, cache and fixed sources', () => {
    const source = {
      id: 'recipe:x',
      title: 'Recipe',
      kind: 'recipe' as const,
      assetCount: 2,
      fixed: true,
      assets: [makePhoto('a'), makePhoto('b')],
      createdAt: 1,
    };
    const state = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'delete' },
      { type: 'REGISTER_SOURCE', source, select: false },
      { type: 'ASSETS_GONE', assetIds: ['a'] },
    );
    expect(state.decisions.a).toBeUndefined();
    expect(state.assetCache.a).toBeUndefined();
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual([]);
    expect(state.undoStacks[ALL_PHOTOS_ID]).toEqual([]);
    expect(state.customSources['recipe:x']?.assets?.map((p) => p.id)).toEqual(['b']);
  });
});

describe('sources', () => {
  it('registering and selecting a source bumps the queue nonce', () => {
    const state = sessionReducer(initialSessionState, {
      type: 'REGISTER_SOURCE',
      source: { id: 's1', title: 'S1', kind: 'list', assetCount: 0, createdAt: 1 },
      select: true,
    });
    expect(state.selectedCollectionId).toBe('s1');
    expect(state.queueNonce).toBe(initialSessionState.queueNonce + 1);
    expect(state.loading).toBe(true);
  });

  it(`keeps at most ${MAX_CUSTOM_SOURCES} sources, never dropping the active one`, () => {
    let state = initialSessionState;
    for (let i = 0; i < MAX_CUSTOM_SOURCES + 3; i += 1) {
      state = sessionReducer(state, {
        type: 'REGISTER_SOURCE',
        source: { id: `s${i}`, title: `S${i}`, kind: 'list', assetCount: 0, createdAt: i },
        select: false,
      });
    }
    expect(Object.keys(state.customSources)).toHaveLength(MAX_CUSTOM_SOURCES);
    expect(state.customSources.s0).toBeUndefined();

    const kept = sessionReducer(state, {
      type: 'REGISTER_SOURCE',
      source: { id: 'old', title: 'Old', kind: 'list', assetCount: 0, createdAt: -1 },
      select: true,
    });
    expect(kept.customSources.old).toBeDefined();
  });

  it('persists as a version 2 session', () => {
    const persisted = toPersisted(withQueue(['a']));
    expect(persisted.version).toBe(2);
    expect(persisted.customSources).toEqual({});
  });
});

describe('starting over', () => {
  it('forgets kept items of the source but keeps deletions, and reloads it', () => {
    const decided = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'delete' },
    );
    const state = sessionReducer(decided, { type: 'RESET_SOURCE', sourceId: ALL_PHOTOS_ID, keptInSource: [] });
    expect(state.decisions).toEqual({ b: 'delete' });
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual([]);
    expect(state.undoStacks[ALL_PHOTOS_ID]).toEqual([]);
    expect(state.queueNonce).toBe(decided.queueNonce + 1);
    expect(state.loading).toBe(true);
  });

  it('brings back photos kept while reviewing another source, and switches to the reset one', () => {
    const state = run(
      withQueue(['a', 'b']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'keep' },
      { type: 'RESET_SOURCE', sourceId: 'screenshots', keptInSource: ['a'] },
    );
    expect(state.selectedCollectionId).toBe('screenshots');
    expect(state.decisions).toEqual({ b: 'keep' });
    // All Photos still remembers its own progress; only the decision on `a` is undone.
    expect(state.collectionProgress[ALL_PHOTOS_ID]?.reviewedIds).toEqual(['a', 'b']);
    expect(state.undoStacks[ALL_PHOTOS_ID]?.map((item) => item.assetId)).toEqual(['b']);
    expect(state.activity.keptIds).toEqual(['b']);
  });

  it('never clears a photo that is marked for deletion', () => {
    const state = run(
      withQueue(['a']),
      { type: 'DECIDE', photo: makePhoto('a'), action: 'delete' },
      { type: 'RESET_SOURCE', sourceId: 'screenshots', keptInSource: ['a'] },
    );
    expect(state.decisions).toEqual({ a: 'delete' });
  });

  it('clears the screen while a reset is being worked out', () => {
    const state = sessionReducer(withQueue(['a']), { type: 'BEGIN_RESET', sourceId: 'screenshots' });
    expect(state.selectedCollectionId).toBe('screenshots');
    expect(state.queue).toEqual([]);
    expect(state.loading).toBe(true);
  });
});

describe('sort order', () => {
  it('defaults to newest first and reloads the source when changed', () => {
    const start = withQueue(['a', 'b']);
    expect(start.sortOrder).toBe('newest');
    const oldest = sessionReducer(start, { type: 'SET_SORT_ORDER', order: 'oldest' });
    expect(oldest.sortOrder).toBe('oldest');
    expect(oldest.queue).toEqual([]);
    expect(oldest.queueNonce).toBe(start.queueNonce + 1);
    expect(sessionReducer(oldest, { type: 'SET_SORT_ORDER', order: 'oldest' })).toBe(oldest);
  });

  it('records which order the resume point belongs to, and keeps it through undo', () => {
    const state = run(
      withQueue(['a', 'b']),
      { type: 'SET_SORT_ORDER', order: 'oldest' },
      { type: 'SET_QUEUE', queue: [makePhoto('a'), makePhoto('b')], hasNextPage: false, totalCount: 2 },
      { type: 'DECIDE', photo: makePhoto('a'), action: 'keep' },
      { type: 'DECIDE', photo: makePhoto('b'), action: 'keep' },
    );
    expect(state.collectionProgress[ALL_PHOTOS_ID]).toMatchObject({ resumeAfterId: 'b', resumeOrder: 'oldest' });
    const undone = sessionReducer(state, { type: 'UNDO' });
    expect(undone.collectionProgress[ALL_PHOTOS_ID]).toMatchObject({ resumeAfterId: 'a', resumeOrder: 'oldest' });
  });

  it('saves the order and restores it, treating older saves as newest first', () => {
    const saved = toPersisted(sessionReducer(withQueue([]), { type: 'SET_SORT_ORDER', order: 'oldest' }));
    expect(saved.sortOrder).toBe('oldest');
    expect(sessionReducer(initialSessionState, { type: 'HYDRATE', payload: saved }).sortOrder).toBe('oldest');
    const { sortOrder: _dropped, ...legacy } = saved;
    expect(sessionReducer(initialSessionState, { type: 'HYDRATE', payload: legacy }).sortOrder).toBe('newest');
  });
});
