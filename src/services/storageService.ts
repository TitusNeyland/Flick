import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PersistedSession } from '@/types';
import { ALL_PHOTOS_ID, STORAGE_KEY } from '@/utils/constants';

const emptySession = (): PersistedSession => ({
  version: 1,
  hasCompletedOnboarding: false,
  selectedCollectionId: ALL_PHOTOS_ID,
  decisions: {},
  collectionProgress: {},
  undoStacks: {},
  assetCache: {},
});

function isPersistedSession(value: unknown): value is PersistedSession {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as PersistedSession;
  return (
    candidate.version === 1 &&
    typeof candidate.hasCompletedOnboarding === 'boolean' &&
    typeof candidate.selectedCollectionId === 'string' &&
    typeof candidate.decisions === 'object' &&
    typeof candidate.collectionProgress === 'object' &&
    typeof candidate.undoStacks === 'object' &&
    typeof candidate.assetCache === 'object'
  );
}

export async function loadSession(): Promise<PersistedSession> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return emptySession();
    }

    const parsed: unknown = JSON.parse(raw);
    if (!isPersistedSession(parsed)) {
      return emptySession();
    }

    return parsed;
  } catch {
    return emptySession();
  }
}

export async function saveSession(session: PersistedSession): Promise<void> {
  const payload: PersistedSession = {
    ...session,
    assetCache: trimCache(session),
  };

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function trimCache(session: PersistedSession): PersistedSession['assetCache'] {
  const keep = new Set<string>();

  for (const [id, action] of Object.entries(session.decisions)) {
    if (action === 'delete') {
      keep.add(id);
    }
  }

  for (const stack of Object.values(session.undoStacks)) {
    for (const decision of stack) {
      keep.add(decision.assetId);
    }
  }

  const next: PersistedSession['assetCache'] = {};
  for (const id of keep) {
    const asset = session.assetCache[id];
    if (asset) {
      next[id] = asset;
    }
  }

  return next;
}
