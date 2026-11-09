import type { PhotoAsset } from './photo';

export type SwipeAction = 'keep' | 'delete';

export type PermissionAccess = 'undetermined' | 'denied' | 'limited' | 'granted';

export interface PermissionSnapshot {
  access: PermissionAccess;
  canAskAgain: boolean;
}

export interface SwipeDecision {
  assetId: string;
  action: SwipeAction;
  collectionId: string;
  decidedAt: number;
}

export interface CollectionProgress {
  reviewedIds: string[];
  resumeAfterId?: string;
}

export interface SessionProgress {
  reviewed: number;
  total: number;
  kept: number;
  toDelete: number;
}

export interface PersistedSession {
  version: 1;
  hasCompletedOnboarding: boolean;
  selectedCollectionId: string;
  decisions: Record<string, SwipeAction>;
  collectionProgress: Record<string, CollectionProgress>;
  undoStacks: Record<string, SwipeDecision[]>;
  assetCache: Record<string, PhotoAsset>;
}

export type DeleteOutcome =
  | { status: 'success'; deletedIds: string[] }
  | { status: 'partial'; deletedIds: string[]; remainingIds: string[] }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string; remainingIds: string[] };

export type ScreenStatus =
  | 'hydrating'
  | 'ready'
  | 'loading'
  | 'empty'
  | 'complete'
  | 'permission-denied'
  | 'error';
