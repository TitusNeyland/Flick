import type {
  PermissionSnapshot,
  PersistedSession,
  PhotoAsset,
  PhotoCollection,
  SwipeAction,
  SwipeDecision,
} from '@/types';
import { ALL_PHOTOS_ID, MAX_UNDO } from '@/utils/constants';
import { milestoneForProgress } from '@/utils/milestones';

export interface SessionState {
  hydrated: boolean;
  hasCompletedOnboarding: boolean;
  permission: PermissionSnapshot;
  collections: PhotoCollection[];
  selectedCollectionId: string;
  decisions: Record<string, SwipeAction>;
  collectionProgress: PersistedSession['collectionProgress'];
  undoStacks: PersistedSession['undoStacks'];
  assetCache: Record<string, PhotoAsset>;
  queue: PhotoAsset[];
  cursor?: string;
  hasNextPage: boolean;
  totalCount: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  milestone: string | null;
  previewPhoto: PhotoAsset | null;
  lastIncoming: SwipeAction | null;
}

export const initialSessionState: SessionState = {
  hydrated: false,
  hasCompletedOnboarding: false,
  permission: { access: 'undetermined', canAskAgain: true },
  collections: [],
  selectedCollectionId: ALL_PHOTOS_ID,
  decisions: {},
  collectionProgress: {},
  undoStacks: {},
  assetCache: {},
  queue: [],
  hasNextPage: false,
  totalCount: 0,
  loading: true,
  loadingMore: false,
  error: null,
  milestone: null,
  previewPhoto: null,
  lastIncoming: null,
};

export type SessionAction =
  | { type: 'HYDRATE'; payload: PersistedSession }
  | { type: 'SET_PERMISSION'; payload: PermissionSnapshot }
  | { type: 'SET_COLLECTIONS'; payload: PhotoCollection[] }
  | { type: 'SELECT_COLLECTION'; collectionId: string }
  | {
      type: 'SET_QUEUE';
      queue: PhotoAsset[];
      cursor?: string;
      hasNextPage: boolean;
      totalCount: number;
    }
  | {
      type: 'APPEND_QUEUE';
      queue: PhotoAsset[];
      cursor?: string;
      hasNextPage: boolean;
      totalCount: number;
    }
  | { type: 'DECIDE'; photo: PhotoAsset; action: SwipeAction }
  | { type: 'UNDO' }
  | { type: 'REMOVE_PENDING'; assetId: string }
  | { type: 'KEEP_ALL_PENDING' }
  | { type: 'ASSETS_GONE'; assetIds: string[] }
  | { type: 'SET_MILESTONE'; message: string | null }
  | { type: 'SET_LOADING'; loading: boolean; loadingMore?: boolean }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'COMPLETE_ONBOARDING' }
  | { type: 'RESET_COLLECTION' }
  | { type: 'SET_PREVIEW'; photo: PhotoAsset | null };

function progressFor(state: SessionState, collectionId = state.selectedCollectionId) {
  return state.collectionProgress[collectionId] ?? { reviewedIds: [] };
}

function uniqueById(assets: PhotoAsset[]): PhotoAsset[] {
  const seen = new Set<string>();
  const result: PhotoAsset[] = [];
  for (const asset of assets) {
    if (!seen.has(asset.id)) {
      seen.add(asset.id);
      result.push(asset);
    }
  }
  return result;
}

function removeAssets(state: SessionState, assetIds: string[]): SessionState {
  const gone = new Set(assetIds);
  const decisions = { ...state.decisions };
  const assetCache = { ...state.assetCache };
  const collectionProgress = { ...state.collectionProgress };

  for (const id of gone) {
    delete decisions[id];
    delete assetCache[id];
  }

  for (const [collectionId, progress] of Object.entries(collectionProgress)) {
    collectionProgress[collectionId] = {
      ...progress,
      reviewedIds: progress.reviewedIds.filter((id) => !gone.has(id)),
      resumeAfterId: progress.resumeAfterId && gone.has(progress.resumeAfterId)
        ? progress.reviewedIds.filter((id) => !gone.has(id)).at(-1)
        : progress.resumeAfterId,
    };
  }

  const undoStacks = Object.fromEntries(
    Object.entries(state.undoStacks).map(([collectionId, stack]) => [
      collectionId,
      stack.filter((item) => !gone.has(item.assetId)),
    ]),
  );

  return {
    ...state,
    decisions,
    assetCache,
    collectionProgress,
    undoStacks,
    queue: state.queue.filter((asset) => !gone.has(asset.id)),
    previewPhoto: state.previewPhoto && gone.has(state.previewPhoto.id) ? null : state.previewPhoto,
  };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'HYDRATE':
      return {
        ...state,
        hydrated: true,
        hasCompletedOnboarding: action.payload.hasCompletedOnboarding,
        selectedCollectionId: action.payload.selectedCollectionId || ALL_PHOTOS_ID,
        decisions: action.payload.decisions,
        collectionProgress: action.payload.collectionProgress,
        undoStacks: action.payload.undoStacks,
        assetCache: action.payload.assetCache,
      };
    case 'SET_PERMISSION':
      return { ...state, permission: action.payload };
    case 'SET_COLLECTIONS':
      return { ...state, collections: action.payload };
    case 'SELECT_COLLECTION':
      return {
        ...state,
        selectedCollectionId: action.collectionId,
        queue: [],
        cursor: undefined,
        hasNextPage: false,
        lastIncoming: null,
        error: null,
      };
    case 'SET_QUEUE':
      return {
        ...state,
        queue: uniqueById(action.queue),
        cursor: action.cursor,
        hasNextPage: action.hasNextPage,
        totalCount: action.totalCount,
        loading: false,
        loadingMore: false,
        error: null,
      };
    case 'APPEND_QUEUE': {
      const existing = new Set(state.queue.map((asset) => asset.id));
      const incoming = action.queue.filter((asset) => !existing.has(asset.id));
      return {
        ...state,
        queue: [...state.queue, ...incoming],
        cursor: action.cursor,
        hasNextPage: action.hasNextPage,
        totalCount: action.totalCount,
        loadingMore: false,
      };
    }
    case 'DECIDE': {
      const current = state.queue[0];
      if (!current || current.id !== action.photo.id) {
        return state;
      }

      const collectionId = state.selectedCollectionId;
      const progress = progressFor(state, collectionId);
      if (progress.reviewedIds.includes(action.photo.id)) {
        return state;
      }

      const previousReviewed = progress.reviewedIds.length;
      const reviewedIds = [...progress.reviewedIds, action.photo.id];
      const decision: SwipeDecision = {
        assetId: action.photo.id,
        action: action.action,
        collectionId,
        decidedAt: Date.now(),
      };
      const undoStack = [...(state.undoStacks[collectionId] ?? []), decision].slice(-MAX_UNDO);
      const nextDecisions = { ...state.decisions, [action.photo.id]: action.action };
      const nextCache = { ...state.assetCache, [action.photo.id]: action.photo };
      const nextQueue = state.queue.slice(1);
      const message = milestoneForProgress(reviewedIds.length, state.totalCount, previousReviewed);

      return {
        ...state,
        decisions: nextDecisions,
        assetCache: nextCache,
        collectionProgress: {
          ...state.collectionProgress,
          [collectionId]: {
            reviewedIds,
            resumeAfterId: action.photo.id,
          },
        },
        undoStacks: {
          ...state.undoStacks,
          [collectionId]: undoStack,
        },
        queue: nextQueue,
        milestone: message ?? state.milestone,
        lastIncoming: null,
      };
    }
    case 'UNDO': {
      const collectionId = state.selectedCollectionId;
      const stack = state.undoStacks[collectionId] ?? [];
      const last = stack[stack.length - 1];
      if (!last) {
        return state;
      }

      const photo = state.assetCache[last.assetId];
      if (!photo) {
        return state;
      }

      const nextDecisions = { ...state.decisions };
      delete nextDecisions[last.assetId];

      const progress = progressFor(state, collectionId);
      const reviewedIds = progress.reviewedIds.filter((id) => id !== last.assetId);

      return {
        ...state,
        decisions: nextDecisions,
        collectionProgress: {
          ...state.collectionProgress,
          [collectionId]: {
            reviewedIds,
            resumeAfterId: reviewedIds.at(-1),
          },
        },
        undoStacks: {
          ...state.undoStacks,
          [collectionId]: stack.slice(0, -1),
        },
        queue: uniqueById([photo, ...state.queue]),
        lastIncoming: last.action,
        previewPhoto:
          state.previewPhoto?.id === last.assetId ? photo : state.previewPhoto,
      };
    }
    case 'REMOVE_PENDING': {
      if (state.decisions[action.assetId] !== 'delete') {
        return state;
      }
      const nextDecisions = { ...state.decisions };
      nextDecisions[action.assetId] = 'keep';
      return { ...state, decisions: nextDecisions };
    }
    case 'KEEP_ALL_PENDING': {
      const nextDecisions = { ...state.decisions };
      for (const [id, value] of Object.entries(nextDecisions)) {
        if (value === 'delete') {
          nextDecisions[id] = 'keep';
        }
      }
      return { ...state, decisions: nextDecisions };
    }
    case 'ASSETS_GONE':
      return removeAssets(state, action.assetIds);
    case 'SET_MILESTONE':
      return { ...state, milestone: action.message };
    case 'SET_LOADING':
      return {
        ...state,
        loading: action.loading,
        loadingMore: action.loadingMore ?? state.loadingMore,
      };
    case 'SET_ERROR':
      return { ...state, error: action.error, loading: false, loadingMore: false };
    case 'COMPLETE_ONBOARDING':
      return { ...state, hasCompletedOnboarding: true };
    case 'RESET_COLLECTION': {
      const collectionId = state.selectedCollectionId;
      return {
        ...state,
        collectionProgress: {
          ...state.collectionProgress,
          [collectionId]: { reviewedIds: [] },
        },
        undoStacks: {
          ...state.undoStacks,
          [collectionId]: [],
        },
        queue: [],
        cursor: undefined,
        lastIncoming: null,
      };
    }
    case 'SET_PREVIEW':
      return { ...state, previewPhoto: action.photo };
    default:
      return state;
  }
}

export function toPersisted(state: SessionState): PersistedSession {
  return {
    version: 1,
    hasCompletedOnboarding: state.hasCompletedOnboarding,
    selectedCollectionId: state.selectedCollectionId,
    decisions: state.decisions,
    collectionProgress: state.collectionProgress,
    undoStacks: state.undoStacks,
    assetCache: state.assetCache,
  };
}
