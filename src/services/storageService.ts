import AsyncStorage from '@react-native-async-storage/async-storage';

import { emptyActivity } from '@/domain/history';
import type { PersistedSession } from '@/types';
import { ALL_PHOTOS_ID, STORAGE_KEY } from '@/utils/constants';

export const emptySession = (): PersistedSession => ({
  version: 2,
  hasCompletedOnboarding: false,
  selectedCollectionId: ALL_PHOTOS_ID,
  decisions: {},
  collectionProgress: {},
  undoStacks: {},
  assetCache: {},
  customSources: {},
  activity: emptyActivity(0),
});

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Accepts any stored payload and returns a valid v2 session. v1 sessions (from Flick 1.0) keep
 * every decision and undo stack and gain empty custom sources and activity.
 */
export function migratePersisted(value: unknown): PersistedSession {
  if (!isObject(value)) {
    return emptySession();
  }
  const base =
    typeof value.hasCompletedOnboarding === 'boolean' &&
    typeof value.selectedCollectionId === 'string' &&
    isObject(value.decisions) &&
    isObject(value.collectionProgress) &&
    isObject(value.undoStacks) &&
    isObject(value.assetCache);
  if (!base) {
    return emptySession();
  }

  const session = value as unknown as PersistedSession;
  if (value.version === 1) {
    return {
      ...session,
      version: 2,
      customSources: {},
      activity: emptyActivity(0),
    };
  }
  if (value.version === 2 && isObject(value.customSources) && isObject(value.activity)) {
    // Sessions saved before Keeper Studio have no `keptIds`; everything else is unchanged.
    const activity = value.activity as Partial<PersistedSession['activity']>;
    return {
      ...session,
      activity: {
        ...emptyActivity(0),
        ...activity,
        keptIds: Array.isArray(activity.keptIds)
          ? activity.keptIds.filter((id): id is string => typeof id === 'string')
          : [],
      },
    };
  }
  return emptySession();
}

export async function loadSession(): Promise<PersistedSession> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? migratePersisted(JSON.parse(raw)) : emptySession();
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

/** Keeps cached assets only for items that are pending deletion or reachable through undo. */
export function trimCache(session: PersistedSession): PersistedSession['assetCache'] {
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
