import { emptyActivity, MAX_KEPT_IDS } from '@/domain/history';
import type { SessionActivity } from '@/domain/types';
import type {
  CustomSource,
  PermissionSnapshot,
  PersistedSession,
  PhotoAsset,
  PhotoCollection,
  SortOrder,
  SwipeAction,
  SwipeDecision,
} from '@/types';
import { ALL_PHOTOS_ID, MAX_CUSTOM_SOURCES, MAX_UNDO } from '@/utils/constants';
import { milestoneForProgress } from '@/utils/milestones';

import { readSortOrder } from './sortOrder';

export interface SessionState {
  hydrated: boolean;
  hasCompletedOnboarding: boolean;
  permission: PermissionSnapshot;
  collections: PhotoCollection[];
  customSources: Record<string, CustomSource>;
  selectedCollectionId: string;
  sortOrder: SortOrder;
  decisions: Record<string, SwipeAction>;
  collectionProgress: PersistedSession['collectionProgress'];
  undoStacks: PersistedSession['undoStacks'];
  assetCache: Record<string, PhotoAsset>;
  activity: SessionActivity;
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
  /** Bumped whenever the active source changes so the queue reloads even for the same id. */
  queueNonce: number;
}

export const initialSessionState: SessionState = {
  hydrated: false,
  hasCompletedOnboarding: false,
  permission: { access: 'undetermined', canAskAgain: true },
  collections: [],
  customSources: {},
  selectedCollectionId: ALL_PHOTOS_ID,
  sortOrder: 'newest',
  decisions: {},
  collectionProgress: {},
  undoStacks: {},
  assetCache: {},
  activity: emptyActivity(0),
  queue: [],
  hasNextPage: false,
  totalCount: 0,
  loading: true,
  loadingMore: false,
  error: null,
  milestone: null,
  previewPhoto: null,
  lastIncoming: null,
  queueNonce: 0,
};

export type SessionAction =
  | { type: 'HYDRATE'; payload: PersistedSession }
  | { type: 'SET_PERMISSION'; payload: PermissionSnapshot }
  | { type: 'SET_COLLECTIONS'; payload: PhotoCollection[] }
  | { type: 'SELECT_COLLECTION'; collectionId: string }
  | { type: 'REGISTER_SOURCE'; source: CustomSource; select: boolean }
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
  | { type: 'DECIDE'; photo: PhotoAsset; action: SwipeAction; now?: number }
  | { type: 'SKIP'; photoId: string }
  | { type: 'MARK_MANY'; assets: PhotoAsset[]; action: SwipeAction; sourceTitle: string }
  | { type: 'UNMARK_MANY'; assetIds: string[] }
  | { type: 'UNDO' }
  | { type: 'REMOVE_PENDING'; assetId: string }
  | { type: 'KEEP_ALL_PENDING' }
  | { type: 'ASSETS_GONE'; assetIds: string[] }
  | { type: 'RESET_ACTIVITY'; now: number }
  | { type: 'SET_MILESTONE'; message: string | null }
  | { type: 'SET_LOADING'; loading: boolean; loadingMore?: boolean }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'COMPLETE_ONBOARDING' }
  | { type: 'SET_SORT_ORDER'; order: SortOrder }
  /** Clears the screen while a reset works out which photos belong to the source. */
  | { type: 'BEGIN_RESET'; sourceId: string }
  /**
   * Starts a source over and selects it. `keptInSource` lists photos kept anywhere (for example
   * while reviewing All Photos) that belong to this source, so they come back too.
   */
  | { type: 'RESET_SOURCE'; sourceId: string; keptInSource: string[] }
  | { type: 'SET_PREVIEW'; photo: PhotoAsset | null };

function progressFor(state: SessionState, collectionId = state.selectedCollectionId) {
  return state.collectionProgress[collectionId] ?? { reviewedIds: [] };
}

export function sourceTitle(state: Pick<SessionState, 'collections' | 'customSources'>, id: string): string {
  return (
    state.customSources[id]?.title ??
    state.collections.find((collection) => collection.id === id)?.title ??
    'All Photos'
  );
}

function withSource(activity: SessionActivity, title: string, now: number): SessionActivity {
  const base = activity.startedAt > 0 ? activity : { ...activity, startedAt: now };
  return base.sourceTitles.includes(title)
    ? base
    : { ...base, sourceTitles: [...base.sourceTitles, title] };
}

function addKept(keptIds: readonly string[], ids: readonly string[]): string[] {
  const without = keptIds.filter((id) => !ids.includes(id));
  return [...without, ...ids].slice(-MAX_KEPT_IDS);
}

function dropKept(keptIds: readonly string[], ids: ReadonlySet<string>): string[] {
  return keptIds.filter((id) => !ids.has(id));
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
    const reviewedIds = progress.reviewedIds.filter((id) => !gone.has(id));
    collectionProgress[collectionId] = {
      ...progress,
      reviewedIds,
      resumeAfterId:
        progress.resumeAfterId && gone.has(progress.resumeAfterId)
          ? reviewedIds.at(-1)
          : progress.resumeAfterId,
    };
  }

  const undoStacks = Object.fromEntries(
    Object.entries(state.undoStacks).map(([collectionId, stack]) => [
      collectionId,
      stack.filter((item) => !gone.has(item.assetId)),
    ]),
  );

  const customSources = Object.fromEntries(
    Object.entries(state.customSources).map(([id, source]) => [
      id,
      source.assets ? { ...source, assets: source.assets.filter((asset) => !gone.has(asset.id)) } : source,
    ]),
  );

  return {
    ...state,
    decisions,
    assetCache,
    collectionProgress,
    undoStacks,
    customSources,
    activity: { ...state.activity, keptIds: dropKept(state.activity.keptIds, gone) },
    queue: state.queue.filter((asset) => !gone.has(asset.id)),
    previewPhoto: state.previewPhoto && gone.has(state.previewPhoto.id) ? null : state.previewPhoto,
  };
}

function pruneSources(
  sources: Record<string, CustomSource>,
  keepId: string,
): Record<string, CustomSource> {
  const entries = Object.values(sources).sort((a, b) => b.createdAt - a.createdAt);
  const kept = entries.filter((source, index) => index < MAX_CUSTOM_SOURCES || source.id === keepId);
  return Object.fromEntries(kept.map((source) => [source.id, source]));
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'HYDRATE':
      return {
        ...state,
        hydrated: true,
        hasCompletedOnboarding: action.payload.hasCompletedOnboarding,
        selectedCollectionId: action.payload.selectedCollectionId || ALL_PHOTOS_ID,
        sortOrder: readSortOrder(action.payload.sortOrder),
        decisions: action.payload.decisions,
        collectionProgress: action.payload.collectionProgress,
        undoStacks: action.payload.undoStacks,
        assetCache: action.payload.assetCache,
        customSources: action.payload.customSources,
        activity: action.payload.activity,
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
        loading: true,
        queueNonce: state.queueNonce + 1,
      };
    case 'REGISTER_SOURCE': {
      const customSources = pruneSources(
        { ...state.customSources, [action.source.id]: action.source },
        action.source.id,
      );
      const next = { ...state, customSources };
      return action.select
        ? sessionReducer(next, { type: 'SELECT_COLLECTION', collectionId: action.source.id })
        : next;
    }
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

      const now = action.now ?? Date.now();
      const previousReviewed = progress.reviewedIds.length;
      const reviewedIds = [...progress.reviewedIds, action.photo.id];
      const decision: SwipeDecision = {
        assetId: action.photo.id,
        action: action.action,
        collectionId,
        decidedAt: now,
      };
      const undoStack = [...(state.undoStacks[collectionId] ?? []), decision].slice(-MAX_UNDO);
      const message = milestoneForProgress(reviewedIds.length, state.totalCount, previousReviewed);
      const activity = withSource(state.activity, sourceTitle(state, collectionId), now);

      return {
        ...state,
        decisions: { ...state.decisions, [action.photo.id]: action.action },
        assetCache: { ...state.assetCache, [action.photo.id]: action.photo },
        collectionProgress: {
          ...state.collectionProgress,
          [collectionId]: { reviewedIds, resumeAfterId: action.photo.id, resumeOrder: state.sortOrder },
        },
        undoStacks: { ...state.undoStacks, [collectionId]: undoStack },
        activity: {
          ...activity,
          reviewed: activity.reviewed + 1,
          kept: activity.kept + (action.action === 'keep' ? 1 : 0),
          markedForDeletion: activity.markedForDeletion + (action.action === 'delete' ? 1 : 0),
          keptIds: action.action === 'keep' ? addKept(activity.keptIds, [action.photo.id]) : activity.keptIds,
        },
        queue: state.queue.slice(1),
        milestone: message ?? state.milestone,
        lastIncoming: null,
      };
    }
    case 'SKIP': {
      // Skipping is not a decision: the photo simply moves to the back of this session's queue.
      const current = state.queue[0];
      if (!current || current.id !== action.photoId || state.queue.length < 2) {
        return state;
      }
      return { ...state, queue: [...state.queue.slice(1), current], lastIncoming: null };
    }
    case 'MARK_MANY': {
      if (action.assets.length === 0) {
        return state;
      }
      const decisions = { ...state.decisions };
      const assetCache = { ...state.assetCache };
      let changedKeep = 0;
      let changedDelete = 0;
      for (const asset of action.assets) {
        if (decisions[asset.id] !== action.action) {
          if (action.action === 'keep') {
            changedKeep += 1;
          } else {
            changedDelete += 1;
          }
        }
        decisions[asset.id] = action.action;
        assetCache[asset.id] = asset;
      }
      const marked = new Set(action.assets.map((asset) => asset.id));
      const ids = [...marked];
      const activity = withSource(state.activity, action.sourceTitle, Date.now());
      return {
        ...state,
        decisions,
        assetCache,
        activity: {
          ...activity,
          reviewed: activity.reviewed + changedKeep + changedDelete,
          kept: activity.kept + changedKeep,
          markedForDeletion: activity.markedForDeletion + changedDelete,
          keptIds: action.action === 'keep' ? addKept(activity.keptIds, ids) : dropKept(activity.keptIds, marked),
        },
        queue: state.queue.filter((asset) => !marked.has(asset.id)),
      };
    }
    case 'UNMARK_MANY': {
      // Returns photos to "undecided": they can show up in sessions and recipes again.
      const gone = new Set(action.assetIds.filter((id) => state.decisions[id] !== undefined));
      if (gone.size === 0) {
        return state;
      }
      const decisions = { ...state.decisions };
      let kept = 0;
      let deletes = 0;
      for (const id of gone) {
        if (decisions[id] === 'keep') {
          kept += 1;
        } else {
          deletes += 1;
        }
        delete decisions[id];
      }
      const collectionProgress = Object.fromEntries(
        Object.entries(state.collectionProgress).map(([collectionId, progress]) => {
          const reviewedIds = progress.reviewedIds.filter((id) => !gone.has(id));
          return [
            collectionId,
            {
              ...progress,
              reviewedIds,
              resumeAfterId:
                progress.resumeAfterId && gone.has(progress.resumeAfterId) ? reviewedIds.at(-1) : progress.resumeAfterId,
            },
          ];
        }),
      );
      const undoStacks = Object.fromEntries(
        Object.entries(state.undoStacks).map(([collectionId, stack]) => [
          collectionId,
          stack.filter((item) => !gone.has(item.assetId)),
        ]),
      );
      return {
        ...state,
        decisions,
        collectionProgress,
        undoStacks,
        activity: {
          ...state.activity,
          reviewed: Math.max(0, state.activity.reviewed - kept - deletes),
          kept: Math.max(0, state.activity.kept - kept),
          markedForDeletion: Math.max(0, state.activity.markedForDeletion - deletes),
          keptIds: dropKept(state.activity.keptIds, gone),
        },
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
          [collectionId]: { ...progress, reviewedIds, resumeAfterId: reviewedIds.at(-1) },
        },
        undoStacks: { ...state.undoStacks, [collectionId]: stack.slice(0, -1) },
        activity: {
          ...state.activity,
          reviewed: Math.max(0, state.activity.reviewed - 1),
          kept: Math.max(0, state.activity.kept - (last.action === 'keep' ? 1 : 0)),
          markedForDeletion: Math.max(
            0,
            state.activity.markedForDeletion - (last.action === 'delete' ? 1 : 0),
          ),
          keptIds: last.action === 'keep' ? dropKept(state.activity.keptIds, new Set([last.assetId])) : state.activity.keptIds,
        },
        queue: uniqueById([photo, ...state.queue]),
        lastIncoming: last.action,
        previewPhoto: state.previewPhoto?.id === last.assetId ? photo : state.previewPhoto,
      };
    }
    case 'REMOVE_PENDING': {
      if (state.decisions[action.assetId] !== 'delete') {
        return state;
      }
      return {
        ...state,
        decisions: { ...state.decisions, [action.assetId]: 'keep' },
        activity: {
          ...state.activity,
          kept: state.activity.kept + 1,
          markedForDeletion: Math.max(0, state.activity.markedForDeletion - 1),
          keptIds: addKept(state.activity.keptIds, [action.assetId]),
        },
      };
    }
    case 'KEEP_ALL_PENDING': {
      const nextDecisions = { ...state.decisions };
      const moved: string[] = [];
      for (const [id, value] of Object.entries(nextDecisions)) {
        if (value === 'delete') {
          nextDecisions[id] = 'keep';
          moved.push(id);
        }
      }
      return {
        ...state,
        decisions: nextDecisions,
        activity: {
          ...state.activity,
          kept: state.activity.kept + moved.length,
          markedForDeletion: Math.max(0, state.activity.markedForDeletion - moved.length),
          keptIds: addKept(state.activity.keptIds, moved),
        },
      };
    }
    case 'ASSETS_GONE':
      return removeAssets(state, action.assetIds);
    case 'RESET_ACTIVITY':
      return { ...state, activity: emptyActivity(action.now) };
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
    case 'SET_SORT_ORDER':
      if (action.order === state.sortOrder) {
        return state;
      }
      // Reload the current source in the new order; progress and decisions are untouched.
      return sessionReducer(
        { ...state, sortOrder: action.order },
        { type: 'SELECT_COLLECTION', collectionId: state.selectedCollectionId },
      );
    case 'BEGIN_RESET':
      return {
        ...state,
        selectedCollectionId: action.sourceId,
        queue: [],
        cursor: undefined,
        hasNextPage: false,
        lastIncoming: null,
        error: null,
        loading: true,
      };
    case 'RESET_SOURCE': {
      // Kept photos become undecided again so they come back. Photos marked for deletion stay
      // marked: they are still waiting in Review deletions, and resetting never drops them silently.
      const cleared = new Set<string>();
      for (const id of [...progressFor(state, action.sourceId).reviewedIds, ...action.keptInSource]) {
        if (state.decisions[id] === 'keep') {
          cleared.add(id);
        }
      }
      const decisions = { ...state.decisions };
      for (const id of cleared) {
        delete decisions[id];
      }
      const undoStacks = Object.fromEntries(
        Object.entries(state.undoStacks).map(([collectionId, stack]) => [
          collectionId,
          collectionId === action.sourceId ? [] : stack.filter((item) => !cleared.has(item.assetId)),
        ]),
      );
      return sessionReducer(
        {
          ...state,
          decisions,
          collectionProgress: { ...state.collectionProgress, [action.sourceId]: { reviewedIds: [] } },
          undoStacks: { ...undoStacks, [action.sourceId]: [] },
          activity: { ...state.activity, keptIds: dropKept(state.activity.keptIds, cleared) },
        },
        { type: 'SELECT_COLLECTION', collectionId: action.sourceId },
      );
    }
    case 'SET_PREVIEW':
      return { ...state, previewPhoto: action.photo };
    default:
      return state;
  }
}

export function toPersisted(state: SessionState): PersistedSession {
  return {
    version: 2,
    hasCompletedOnboarding: state.hasCompletedOnboarding,
    selectedCollectionId: state.selectedCollectionId,
    decisions: state.decisions,
    collectionProgress: state.collectionProgress,
    undoStacks: state.undoStacks,
    assetCache: state.assetCache,
    customSources: state.customSources,
    activity: state.activity,
    sortOrder: state.sortOrder,
  };
}
