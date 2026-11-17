import { makePhoto } from '@/test-utils/fixtures';
import type { PersistedSession } from '@/types';
import { STORAGE_KEY } from '@/utils/constants';

import { emptySession, loadSession, migratePersisted, saveSession, trimCache } from '../storageService';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      clear: () => store.clear(),
    },
  };
});

const v1Session = {
  version: 1,
  hasCompletedOnboarding: true,
  selectedCollectionId: 'all',
  decisions: { a: 'delete', b: 'keep' },
  collectionProgress: { all: { reviewedIds: ['a', 'b'] } },
  undoStacks: { all: [{ assetId: 'b', action: 'keep', collectionId: 'all', decidedAt: 1 }] },
  assetCache: { a: makePhoto('a'), b: makePhoto('b'), c: makePhoto('c') },
};

describe('session restoration', () => {
  it('upgrades a Flick 1.0 session without losing decisions or undo history', () => {
    const migrated = migratePersisted(v1Session);
    expect(migrated.version).toBe(2);
    expect(migrated.decisions).toEqual(v1Session.decisions);
    expect(migrated.undoStacks).toEqual(v1Session.undoStacks);
    expect(migrated.customSources).toEqual({});
    expect(migrated.activity.reviewed).toBe(0);
  });

  it('falls back to an empty session for corrupt or unknown payloads', () => {
    expect(migratePersisted(null)).toEqual(emptySession());
    expect(migratePersisted('nope')).toEqual(emptySession());
    expect(migratePersisted({ ...v1Session, decisions: [] })).toEqual(emptySession());
    expect(migratePersisted({ ...v1Session, version: 3 })).toEqual(emptySession());
    expect(migratePersisted({ ...v1Session, version: 2 })).toEqual(emptySession());
  });

  it('caches only assets that are pending deletion or reachable through undo', () => {
    const session = migratePersisted(v1Session);
    expect(Object.keys(trimCache(session)).sort()).toEqual(['a', 'b']);
  });

  it('round-trips through storage', async () => {
    const session: PersistedSession = migratePersisted(v1Session);
    await saveSession(session);
    const restored = await loadSession();
    expect(restored.decisions).toEqual(session.decisions);
    expect(Object.keys(restored.assetCache).sort()).toEqual(['a', 'b']);
    expect(restored.version).toBe(2);
  });

  it('recovers from unparseable stored JSON', async () => {
    const storage = jest.requireMock('@react-native-async-storage/async-storage').default;
    await storage.setItem(STORAGE_KEY, '{oops');
    expect(await loadSession()).toEqual(emptySession());
  });
});
