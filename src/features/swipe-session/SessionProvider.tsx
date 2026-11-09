import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { deletePhotos } from '@/features/deletion/deletePhotos';
import {
  expandLimitedSelection,
  readPhotoPermission,
  requestPhotoPermission,
} from '@/features/media-library/permissions';
import {
  fetchCollections,
  fetchPhotoPage,
  prefetchUris,
  resolveDisplayUri,
  subscribeToLibraryChanges,
} from '@/services/photoService';
import { loadSession, saveSession } from '@/services/storageService';
import type {
  DeleteOutcome,
  PermissionSnapshot,
  PhotoAsset,
  PhotoCollection,
  ScreenStatus,
  SessionProgress,
  SwipeAction,
} from '@/types';
import { ALL_PHOTOS_ID, MAX_PAGES_PER_FILL, PAGE_SIZE, PREFETCH_AHEAD } from '@/utils/constants';

import {
  initialSessionState,
  sessionReducer,
  toPersisted,
  type SessionState,
} from './sessionReducer';

interface SessionContextValue {
  hydrated: boolean;
  hasCompletedOnboarding: boolean;
  permission: PermissionSnapshot;
  collections: PhotoCollection[];
  selectedCollection: PhotoCollection | null;
  currentPhoto: PhotoAsset | null;
  nextPhoto: PhotoAsset | null;
  progress: SessionProgress;
  pendingPhotos: PhotoAsset[];
  pendingCount: number;
  canUndo: boolean;
  status: ScreenStatus;
  error: string | null;
  milestone: string | null;
  lastIncoming: SwipeAction | null;
  previewPhoto: PhotoAsset | null;
  completeOnboarding: () => void;
  requestAccess: () => Promise<PermissionSnapshot>;
  refreshPermission: () => Promise<PermissionSnapshot>;
  expandAccess: () => Promise<void>;
  selectCollection: (collectionId: string) => void;
  decide: (action: SwipeAction) => boolean;
  undo: () => boolean;
  removeFromPending: (assetId: string) => void;
  keepAllPending: () => void;
  confirmDelete: () => Promise<DeleteOutcome>;
  startAnotherCleanup: () => void;
  setPreviewPhoto: (photo: PhotoAsset | null) => void;
  clearMilestone: () => void;
  retryLoad: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function pendingIdsFrom(state: SessionState): string[] {
  return Object.entries(state.decisions)
    .filter(([, action]) => action === 'delete')
    .map(([id]) => id);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState);
  const stateRef = useRef(state);
  const loadGeneration = useRef(0);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadingMoreRef = useRef(false);

  stateRef.current = state;

  const persist = useCallback((immediate = false) => {
    const write = () => {
      void saveSession(toPersisted(stateRef.current));
    };

    if (immediate) {
      if (persistTimer.current) {
        clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
      write();
      return;
    }

    if (persistTimer.current) {
      clearTimeout(persistTimer.current);
    }
    persistTimer.current = setTimeout(write, 80);
  }, []);

  const loadPhotos = useCallback(
    async (mode: 'reset' | 'more') => {
      const snapshot = stateRef.current;
      const collection =
        snapshot.collections.find((item) => item.id === snapshot.selectedCollectionId) ??
        snapshot.collections[0];

      if (!collection) {
        dispatch({ type: 'SET_QUEUE', queue: [], hasNextPage: false, totalCount: 0 });
        return;
      }

      if (mode === 'more') {
        if (!snapshot.hasNextPage || loadingMoreRef.current) {
          return;
        }
        loadingMoreRef.current = true;
        dispatch({ type: 'SET_LOADING', loading: false, loadingMore: true });
      } else {
        loadGeneration.current += 1;
        dispatch({ type: 'SET_LOADING', loading: true, loadingMore: false });
      }

      const generation = loadGeneration.current;
      const reviewed = new Set(
        snapshot.collectionProgress[snapshot.selectedCollectionId]?.reviewedIds ?? [],
      );
      const skipDelete = new Set(pendingIdsFrom(snapshot));
      let cursor = mode === 'more' ? snapshot.cursor : snapshot.collectionProgress[snapshot.selectedCollectionId]?.resumeAfterId;
      let hasNextPage = true;
      let totalCount = collection.assetCount ?? 0;
      const assembled: PhotoAsset[] = [];
      let pages = 0;

      try {
        while (assembled.length < PAGE_SIZE && hasNextPage && pages < MAX_PAGES_PER_FILL) {
          const page = await fetchPhotoPage(collection, cursor);
          if (generation !== loadGeneration.current) {
            return;
          }

          cursor = page.endCursor;
          hasNextPage = page.hasNextPage;
          totalCount = page.totalCount;
          pages += 1;

          for (const asset of page.assets) {
            if (reviewed.has(asset.id) || skipDelete.has(asset.id)) {
              continue;
            }
            assembled.push(asset);
          }

          if (page.assets.length === 0) {
            hasNextPage = false;
            break;
          }
        }

        if (mode === 'more') {
          dispatch({
            type: 'APPEND_QUEUE',
            queue: assembled,
            cursor,
            hasNextPage,
            totalCount,
          });
        } else {
          dispatch({
            type: 'SET_QUEUE',
            queue: assembled,
            cursor,
            hasNextPage,
            totalCount,
          });
        }
      } catch {
        if (generation === loadGeneration.current) {
          dispatch({ type: 'SET_ERROR', error: "We couldn't load this album." });
        }
      } finally {
        loadingMoreRef.current = false;
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      const [persisted, permission] = await Promise.all([loadSession(), readPhotoPermission()]);
      if (cancelled) {
        return;
      }
      dispatch({ type: 'HYDRATE', payload: persisted });
      dispatch({ type: 'SET_PERMISSION', payload: permission });
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!state.hydrated) {
      return;
    }
    if (state.permission.access !== 'granted' && state.permission.access !== 'limited') {
      dispatch({ type: 'SET_LOADING', loading: false });
      return;
    }

    let cancelled = false;
    const bootstrap = async () => {
      try {
        const collections = await fetchCollections();
        if (cancelled) {
          return;
        }
        dispatch({ type: 'SET_COLLECTIONS', payload: collections });
        const selectedId = stateRef.current.selectedCollectionId;
        const selectedStillExists = collections.some((collection) => collection.id === selectedId);
        if (!selectedStillExists) {
          dispatch({ type: 'SELECT_COLLECTION', collectionId: ALL_PHOTOS_ID });
        }
      } catch {
        if (!cancelled) {
          dispatch({ type: 'SET_ERROR', error: "We couldn't load your photo library." });
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [state.hydrated, state.permission.access]);

  useEffect(() => {
    if (!state.hydrated || state.collections.length === 0) {
      return;
    }
    if (state.permission.access !== 'granted' && state.permission.access !== 'limited') {
      return;
    }
    void loadPhotos('reset');
  }, [
    state.hydrated,
    state.collections,
    state.selectedCollectionId,
    state.permission.access,
    loadPhotos,
  ]);

  useEffect(() => {
    if (state.queue.length < PREFETCH_AHEAD && state.hasNextPage && !state.loading) {
      void loadPhotos('more');
    }
  }, [state.queue.length, state.hasNextPage, state.loading, loadPhotos]);

  useEffect(() => {
    const upcoming = state.queue.slice(0, 4);
    void Promise.all(
      upcoming.map((asset) => resolveDisplayUri(asset.id, asset.uri)),
    ).then((uris) => {
      prefetchUris(uris.filter((uri): uri is string => Boolean(uri)));
    });
  }, [state.queue]);

  useEffect(() => {
    if (state.hydrated) {
      persist();
    }
  }, [
    state.hasCompletedOnboarding,
    state.selectedCollectionId,
    state.decisions,
    state.collectionProgress,
    state.undoStacks,
    state.hydrated,
    persist,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (status) => {
      if (status !== 'active') {
        persist(true);
      }
    });
    return () => sub.remove();
  }, [persist]);

  useEffect(() => {
    const sub = subscribeToLibraryChanges((event) => {
      if (event.deletedAssets && event.deletedAssets.length > 0) {
        dispatch({
          type: 'ASSETS_GONE',
          assetIds: event.deletedAssets.map((asset) => asset.id),
        });
      }
      if (!event.hasIncrementalChanges) {
        void loadPhotos('reset');
      }
    });
    return () => sub.remove();
  }, [loadPhotos]);

  useEffect(() => {
    if (!state.milestone) {
      return;
    }
    const timer = setTimeout(() => dispatch({ type: 'SET_MILESTONE', message: null }), 1700);
    return () => clearTimeout(timer);
  }, [state.milestone]);

  const selectedCollection =
    state.collections.find((collection) => collection.id === state.selectedCollectionId) ??
    state.collections[0] ??
    null;

  const progress = useMemo<SessionProgress>(() => {
    const reviewedIds =
      state.collectionProgress[state.selectedCollectionId]?.reviewedIds ?? [];
    let kept = 0;
    let toDelete = 0;
    for (const id of reviewedIds) {
      if (state.decisions[id] === 'keep') {
        kept += 1;
      }
      if (state.decisions[id] === 'delete') {
        toDelete += 1;
      }
    }
    return {
      reviewed: reviewedIds.length,
      total: Math.max(state.totalCount, reviewedIds.length),
      kept,
      toDelete,
    };
  }, [state.collectionProgress, state.selectedCollectionId, state.decisions, state.totalCount]);

  const pendingPhotos = useMemo(() => {
    return pendingIdsFrom(state)
      .map((id) => state.assetCache[id])
      .filter((asset): asset is PhotoAsset => Boolean(asset));
  }, [state]);

  const status = useMemo<ScreenStatus>(() => {
    if (!state.hydrated) {
      return 'hydrating';
    }
    if (state.permission.access === 'denied') {
      return 'permission-denied';
    }
    if (state.error) {
      return 'error';
    }
    if (state.loading && state.queue.length === 0) {
      return 'loading';
    }
    if (
      (state.permission.access === 'granted' || state.permission.access === 'limited') &&
      !state.hasNextPage &&
      !state.loadingMore &&
      state.queue.length === 0
    ) {
      return progress.reviewed > 0 ? 'complete' : 'empty';
    }
    return 'ready';
  }, [state, progress.reviewed]);

  const completeOnboarding = useCallback(() => {
    dispatch({ type: 'COMPLETE_ONBOARDING' });
  }, []);

  const requestAccess = useCallback(async () => {
    const permission = await requestPhotoPermission();
    dispatch({ type: 'SET_PERMISSION', payload: permission });
    return permission;
  }, []);

  const refreshPermission = useCallback(async () => {
    const permission = await readPhotoPermission();
    dispatch({ type: 'SET_PERMISSION', payload: permission });
    return permission;
  }, []);

  const expandAccess = useCallback(async () => {
    await expandLimitedSelection();
    const permission = await readPhotoPermission();
    dispatch({ type: 'SET_PERMISSION', payload: permission });
    void loadPhotos('reset');
  }, [loadPhotos]);

  const selectCollection = useCallback((collectionId: string) => {
    dispatch({ type: 'SELECT_COLLECTION', collectionId });
  }, []);

  const decide = useCallback((action: SwipeAction) => {
    const photo = stateRef.current.queue[0];
    if (!photo) {
      return false;
    }
    dispatch({ type: 'DECIDE', photo, action });
    return true;
  }, []);

  const undo = useCallback(() => {
    const stack = stateRef.current.undoStacks[stateRef.current.selectedCollectionId] ?? [];
    if (stack.length === 0) {
      return false;
    }
    dispatch({ type: 'UNDO' });
    return true;
  }, []);

  const removeFromPending = useCallback((assetId: string) => {
    dispatch({ type: 'REMOVE_PENDING', assetId });
  }, []);

  const keepAllPending = useCallback(() => {
    dispatch({ type: 'KEEP_ALL_PENDING' });
  }, []);

  const confirmDelete = useCallback(async (): Promise<DeleteOutcome> => {
    const ids = pendingIdsFrom(stateRef.current);
    const result = await deletePhotos(ids);
    if (result.status === 'success' || result.status === 'partial') {
      dispatch({ type: 'ASSETS_GONE', assetIds: result.deletedIds });
      persist(true);
    }
    return result;
  }, [persist]);

  const startAnotherCleanup = useCallback(() => {
    dispatch({ type: 'RESET_COLLECTION' });
    void loadPhotos('reset');
  }, [loadPhotos]);

  const setPreviewPhoto = useCallback((photo: PhotoAsset | null) => {
    dispatch({ type: 'SET_PREVIEW', photo });
  }, []);

  const clearMilestone = useCallback(() => {
    dispatch({ type: 'SET_MILESTONE', message: null });
  }, []);

  const retryLoad = useCallback(() => {
    dispatch({ type: 'SET_ERROR', error: null });
    void loadPhotos('reset');
  }, [loadPhotos]);

  const value = useMemo<SessionContextValue>(
    () => ({
      hydrated: state.hydrated,
      hasCompletedOnboarding: state.hasCompletedOnboarding,
      permission: state.permission,
      collections: state.collections,
      selectedCollection,
      currentPhoto: state.queue[0] ?? null,
      nextPhoto: state.queue[1] ?? null,
      progress,
      pendingPhotos,
      pendingCount: pendingPhotos.length,
      canUndo: (state.undoStacks[state.selectedCollectionId] ?? []).length > 0,
      status,
      error: state.error,
      milestone: state.milestone,
      lastIncoming: state.lastIncoming,
      previewPhoto: state.previewPhoto,
      completeOnboarding,
      requestAccess,
      refreshPermission,
      expandAccess,
      selectCollection,
      decide,
      undo,
      removeFromPending,
      keepAllPending,
      confirmDelete,
      startAnotherCleanup,
      setPreviewPhoto,
      clearMilestone,
      retryLoad,
    }),
    [
      state,
      selectedCollection,
      progress,
      pendingPhotos,
      status,
      completeOnboarding,
      requestAccess,
      refreshPermission,
      expandAccess,
      selectCollection,
      decide,
      undo,
      removeFromPending,
      keepAllPending,
      confirmDelete,
      startAnotherCleanup,
      setPreviewPhoto,
      clearMilestone,
      retryLoad,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useSession must be used within SessionProvider');
  }
  return value;
}
