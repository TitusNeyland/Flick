import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { deletePhotos } from '@/features/deletion/deletePhotos';
import { useActivity, useLibrary } from '@/features/library/LibraryProvider';
import {
  expandLimitedSelection,
  readPhotoPermission,
  requestPhotoPermission,
} from '@/features/media-library/permissions';
import { buildHistoryEntry } from '@/domain/history';
import { partitionForDeletion } from '@/domain/selection';
import type { SessionActivity } from '@/domain/types';
import {
  fetchCollections,
  fetchPhotoPage,
  fetchSourceAssetIds,
  subscribeToLibraryChanges,
} from '@/services/photoService';
import { loadSession, saveSession } from '@/services/storageService';
import type {
  CollectionKind,
  CustomSource,
  DeleteOutcome,
  PermissionSnapshot,
  PhotoAsset,
  PhotoCollection,
  ScreenStatus,
  SessionProgress,
  SortOrder,
  SwipeAction,
} from '@/types';
import { ALL_PHOTOS_ID, MAX_PAGES_PER_FILL, PAGE_SIZE, PREFETCH_AHEAD } from '@/utils/constants';
import { makeId } from '@/utils/ids';

import {
  initialSessionState,
  sessionReducer,
  toPersisted,
  type SessionState,
} from './sessionReducer';
import { orderFixedList, resumeCursor } from './sortOrder';

/** Cards rendered invisibly behind the stack so their renditions are decoded before they show. */
export const WARM_AHEAD = 2;

export interface StartSessionInput {
  /** Reuse an id (e.g. `month:2024-06`) to resume that source's progress. */
  id?: string;
  title: string;
  kind: CollectionKind;
  /** Fixed list to review. Omit to page the library with the query fields below. */
  assets?: PhotoAsset[];
  /** The list is ranked by size or length and keeps that order instead of following newest/oldest. */
  ranked?: boolean;
  mediaTypes?: ('photo' | 'video')[];
  createdAfter?: number;
  createdBefore?: number;
}

interface SessionContextValue {
  hydrated: boolean;
  hasCompletedOnboarding: boolean;
  permission: PermissionSnapshot;
  collections: PhotoCollection[];
  recentSources: CustomSource[];
  selectedCollection: PhotoCollection | null;
  sortOrder: SortOrder;
  /** How many photos have been reviewed in each source, by source id. */
  reviewedCounts: Readonly<Record<string, number>>;
  /** True while a source is being started over. */
  resetting: boolean;
  currentPhoto: PhotoAsset | null;
  nextPhoto: PhotoAsset | null;
  /** Photos after `nextPhoto`, for warming the image cache. */
  upcomingPhotos: PhotoAsset[];
  queueLength: number;
  progress: SessionProgress;
  decisions: Readonly<Record<string, SwipeAction>>;
  pendingPhotos: PhotoAsset[];
  pendingIds: string[];
  pendingCount: number;
  activity: SessionActivity;
  canUndo: boolean;
  canSkip: boolean;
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
  startSession: (input: StartSessionInput) => string;
  decide: (action: SwipeAction) => boolean;
  skip: () => boolean;
  markMany: (assets: PhotoAsset[], action: SwipeAction, sourceTitle: string) => void;
  unmarkMany: (assetIds: string[]) => void;
  undo: () => boolean;
  removeFromPending: (assetId: string) => void;
  keepAllPending: () => void;
  confirmDelete: (options?: { overrideProtection?: boolean }) => Promise<DeleteOutcome>;
  setSortOrder: (order: SortOrder) => void;
  /**
   * Starts a source over from its first photo and switches to it. Kept photos in it come back,
   * including ones kept while reviewing another source; photos marked for deletion stay marked.
   */
  resetSource: (sourceId: string) => Promise<void>;
  setPreviewPhoto: (photo: PhotoAsset | null) => void;
  clearMilestone: () => void;
  retryLoad: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function pendingIdsFrom(state: Pick<SessionState, 'decisions'>): string[] {
  return Object.entries(state.decisions)
    .filter(([, action]) => action === 'delete')
    .map(([id]) => id);
}

function findSource(state: SessionState): PhotoCollection | undefined {
  return (
    state.customSources[state.selectedCollectionId] ??
    state.collections.find((item) => item.id === state.selectedCollectionId)
  );
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const library = useLibrary();
  const { noteDecision } = useActivity();
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState);
  const stateRef = useRef(state);
  const libraryRef = useRef(library);
  const loadGeneration = useRef(0);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadingMoreRef = useRef(false);
  /** Holds off loading while a reset is still working out what to clear. */
  const resettingRef = useRef(false);
  const [resetting, setResetting] = useState(false);

  stateRef.current = state;
  libraryRef.current = library;

  const persist = useCallback((immediate = false) => {
    const write = () => {
      void saveSession(toPersisted(stateRef.current));
    };

    if (persistTimer.current) {
      clearTimeout(persistTimer.current);
      persistTimer.current = null;
    }
    if (immediate) {
      write();
      return;
    }
    persistTimer.current = setTimeout(write, 80);
  }, []);

  const loadPhotos = useCallback(async (mode: 'reset' | 'more') => {
    if (resettingRef.current) {
      return;
    }
    const snapshot = stateRef.current;
    const order = snapshot.sortOrder;
    const source = findSource(snapshot) ?? snapshot.collections[0];

    if (!source) {
      dispatch({ type: 'SET_QUEUE', queue: [], hasNextPage: false, totalCount: 0 });
      return;
    }

    const reviewed = new Set(snapshot.collectionProgress[source.id]?.reviewedIds ?? []);
    const alreadyDecided = (id: string) => reviewed.has(id) || snapshot.decisions[id] !== undefined;

    if (source.fixed) {
      if (mode === 'more') {
        return;
      }
      const custom = snapshot.customSources[source.id];
      const all = custom?.assets ?? [];
      dispatch({
        type: 'SET_QUEUE',
        queue: orderFixedList(all, order, custom?.ranked).filter((asset) => !alreadyDecided(asset.id)),
        hasNextPage: false,
        totalCount: all.length,
      });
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
    let cursor =
      mode === 'more' ? snapshot.cursor : resumeCursor(snapshot.collectionProgress[source.id], order);
    let hasNextPage = true;
    let totalCount = source.assetCount ?? 0;
    const assembled: PhotoAsset[] = [];
    let pages = 0;

    try {
      while (assembled.length < PAGE_SIZE && hasNextPage && pages < MAX_PAGES_PER_FILL) {
        const page = await fetchPhotoPage(source, cursor, order);
        if (generation !== loadGeneration.current) {
          return;
        }

        cursor = page.endCursor;
        hasNextPage = page.hasNextPage;
        totalCount = page.totalCount;
        pages += 1;

        for (const asset of page.assets) {
          if (!alreadyDecided(asset.id)) {
            assembled.push(asset);
          }
        }

        if (page.assets.length === 0) {
          hasNextPage = false;
          break;
        }
      }

      dispatch({
        type: mode === 'more' ? 'APPEND_QUEUE' : 'SET_QUEUE',
        queue: assembled,
        cursor,
        hasNextPage,
        totalCount,
      });
    } catch {
      if (generation === loadGeneration.current) {
        dispatch({ type: 'SET_ERROR', error: "We couldn't load these photos." });
      }
    } finally {
      loadingMoreRef.current = false;
    }
  }, []);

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

  const { setPermissionAccess } = library;
  useEffect(() => {
    setPermissionAccess(state.permission.access);
  }, [setPermissionAccess, state.permission.access]);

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
        const exists =
          collections.some((collection) => collection.id === selectedId) ||
          Boolean(stateRef.current.customSources[selectedId]);
        if (!exists) {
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
    state.queueNonce,
    state.permission.access,
    loadPhotos,
  ]);

  useEffect(() => {
    if (state.queue.length < PREFETCH_AHEAD && state.hasNextPage && !state.loading) {
      void loadPhotos('more');
    }
  }, [state.queue.length, state.hasNextPage, state.loading, loadPhotos]);

  useEffect(() => {
    if (state.hydrated) {
      persist();
    }
  }, [
    state.hasCompletedOnboarding,
    state.selectedCollectionId,
    state.sortOrder,
    state.decisions,
    state.collectionProgress,
    state.undoStacks,
    state.customSources,
    state.activity,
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

  useEffect(
    () => () => {
      if (persistTimer.current) {
        clearTimeout(persistTimer.current);
      }
    },
    [],
  );

  const selectedCollection = findSource(state) ?? state.collections[0] ?? null;

  const progress = useMemo<SessionProgress>(() => {
    const reviewedIds = state.collectionProgress[state.selectedCollectionId]?.reviewedIds ?? [];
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

  const decisions = state.decisions;
  const pendingIds = useMemo(() => pendingIdsFrom({ decisions }), [decisions]);

  const pendingPhotos = useMemo(
    () =>
      pendingIds
        .map((id) => state.assetCache[id])
        .filter((asset): asset is PhotoAsset => Boolean(asset)),
    [pendingIds, state.assetCache],
  );

  const reviewedCounts = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(state.collectionProgress).map(([id, progress]) => [id, progress.reviewedIds.length]),
      ),
    [state.collectionProgress],
  );

  const recentSources = useMemo(
    () => Object.values(state.customSources).sort((a, b) => b.createdAt - a.createdAt),
    [state.customSources],
  );

  const upcomingPhotos = useMemo(() => state.queue.slice(2, 2 + WARM_AHEAD), [state.queue]);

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

  const startSession = useCallback((input: StartSessionInput) => {
    const id = input.id ?? makeId('src');
    const source: CustomSource = {
      id,
      title: input.title,
      kind: input.kind,
      assetCount: input.assets?.length ?? null,
      fixed: Boolean(input.assets),
      ranked: input.ranked === true,
      assets: input.assets,
      mediaTypes: input.mediaTypes,
      createdAfter: input.createdAfter,
      createdBefore: input.createdBefore,
      createdAt: Date.now(),
    };
    dispatch({ type: 'REGISTER_SOURCE', source, select: true });
    return id;
  }, []);

  const decide = useCallback(
    (action: SwipeAction) => {
      const photo = stateRef.current.queue[0];
      if (!photo) {
        return false;
      }
      dispatch({ type: 'DECIDE', photo, action });
      noteDecision(photo.id, action, 1);
      return true;
    },
    [noteDecision],
  );

  const skip = useCallback(() => {
    const photo = stateRef.current.queue[0];
    if (!photo || stateRef.current.queue.length < 2) {
      return false;
    }
    dispatch({ type: 'SKIP', photoId: photo.id });
    return true;
  }, []);

  const markMany = useCallback(
    (assets: PhotoAsset[], action: SwipeAction, sourceTitle: string) => {
      const changed = assets.filter((asset) => stateRef.current.decisions[asset.id] !== action);
      dispatch({ type: 'MARK_MANY', assets, action, sourceTitle });
      for (const asset of changed) {
        noteDecision(asset.id, action, 1);
      }
    },
    [noteDecision],
  );

  const unmarkMany = useCallback(
    (assetIds: string[]) => {
      const current = stateRef.current.decisions;
      const affected = assetIds.filter((id) => current[id] !== undefined);
      if (affected.length === 0) {
        return;
      }
      for (const id of affected) {
        noteDecision(id, current[id] ?? 'keep', -1);
      }
      dispatch({ type: 'UNMARK_MANY', assetIds: affected });
    },
    [noteDecision],
  );

  const undo = useCallback(() => {
    const stack = stateRef.current.undoStacks[stateRef.current.selectedCollectionId] ?? [];
    const last = stack[stack.length - 1];
    if (!last) {
      return false;
    }
    dispatch({ type: 'UNDO' });
    noteDecision(last.assetId, last.action, -1);
    return true;
  }, [noteDecision]);

  const removeFromPending = useCallback((assetId: string) => {
    dispatch({ type: 'REMOVE_PENDING', assetId });
    void libraryRef.current.recordRescued([assetId]);
  }, []);

  const keepAllPending = useCallback(() => {
    dispatch({ type: 'KEEP_ALL_PENDING' });
  }, []);

  const confirmDelete = useCallback(
    async (options: { overrideProtection?: boolean } = {}): Promise<DeleteOutcome> => {
      const lib = libraryRef.current;
      const requested = pendingIdsFrom(stateRef.current);
      const { deletable, protectedBlocked } = partitionForDeletion(
        requested,
        lib.protectedIds,
        options.overrideProtection === true,
      );
      if (deletable.length === 0) {
        return { status: 'success', deletedIds: [], heldBackIds: protectedBlocked };
      }

      const assetsById = lib.assetsById;
      const activity = stateRef.current.activity;
      const result = await deletePhotos(deletable);

      if (result.status === 'success' || result.status === 'partial') {
        const remainingIds = result.status === 'partial' ? result.remainingIds : [];
        dispatch({ type: 'ASSETS_GONE', assetIds: result.deletedIds });
        if (result.deletedIds.length > 0) {
          await lib.recordHistory(
            buildHistoryEntry({
              id: makeId('hist'),
              now: Date.now(),
              activity,
              selectedCount: deletable.length,
              result: { status: result.status, deletedIds: result.deletedIds, remainingIds },
              assetsById,
            }),
          );
          dispatch({ type: 'RESET_ACTIVITY', now: Date.now() });
          await lib.markRemoved(result.deletedIds);
        }
        persist(true);
        return result.status === 'success'
          ? { status: 'success', deletedIds: result.deletedIds, heldBackIds: protectedBlocked }
          : {
              status: 'partial',
              deletedIds: result.deletedIds,
              remainingIds,
              heldBackIds: protectedBlocked,
            };
      }
      return result;
    },
    [persist],
  );

  const setSortOrder = useCallback((order: SortOrder) => {
    dispatch({ type: 'SET_SORT_ORDER', order });
  }, []);

  const resetSource = useCallback(async (sourceId: string) => {
    if (resettingRef.current) {
      return;
    }
    const snapshot = stateRef.current;
    const source = snapshot.customSources[sourceId] ?? snapshot.collections.find((item) => item.id === sourceId);
    if (!source) {
      return;
    }
    // Photos kept while reviewing a different source are not in this source's progress, so check
    // which of them belong here; those come back too.
    const reviewed = new Set(snapshot.collectionProgress[sourceId]?.reviewedIds ?? []);
    const keptElsewhere = Object.entries(snapshot.decisions)
      .filter(([id, action]) => action === 'keep' && !reviewed.has(id))
      .map(([id]) => id);

    resettingRef.current = true;
    setResetting(true);
    loadGeneration.current += 1;
    dispatch({ type: 'BEGIN_RESET', sourceId });

    let keptInSource: string[] = [];
    try {
      if (keptElsewhere.length > 0) {
        const members = source.fixed
          ? new Set((snapshot.customSources[sourceId]?.assets ?? []).map((asset) => asset.id))
          : await fetchSourceAssetIds(source);
        keptInSource = members ? keptElsewhere.filter((id) => members.has(id)) : [];
      }
    } finally {
      resettingRef.current = false;
      setResetting(false);
      dispatch({ type: 'RESET_SOURCE', sourceId, keptInSource });
    }
  }, []);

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
      recentSources,
      selectedCollection,
      sortOrder: state.sortOrder,
      reviewedCounts,
      resetting,
      currentPhoto: state.queue[0] ?? null,
      nextPhoto: state.queue[1] ?? null,
      upcomingPhotos,
      queueLength: state.queue.length,
      progress,
      decisions: state.decisions,
      pendingPhotos,
      pendingIds,
      pendingCount: pendingIds.length,
      activity: state.activity,
      canUndo: (state.undoStacks[state.selectedCollectionId] ?? []).length > 0,
      canSkip: state.queue.length > 1,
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
      startSession,
      decide,
      skip,
      markMany,
      unmarkMany,
      undo,
      removeFromPending,
      keepAllPending,
      confirmDelete,
      setSortOrder,
      resetSource,
      setPreviewPhoto,
      clearMilestone,
      retryLoad,
    }),
    [
      state,
      recentSources,
      selectedCollection,
      reviewedCounts,
      resetting,
      upcomingPhotos,
      progress,
      pendingPhotos,
      pendingIds,
      status,
      completeOnboarding,
      requestAccess,
      refreshPermission,
      expandAccess,
      selectCollection,
      startSession,
      decide,
      skip,
      markMany,
      unmarkMany,
      undo,
      removeFromPending,
      keepAllPending,
      confirmDelete,
      setSortOrder,
      resetSource,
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
