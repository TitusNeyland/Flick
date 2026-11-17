import type { SessionActivity } from '@/domain/types';

import type { CustomSource, PhotoAsset } from './photo';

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

/** The order photos come up in on the Swipe tab, by the date they were taken. */
export type SortOrder = 'newest' | 'oldest';

export interface CollectionProgress {
  reviewedIds: string[];
  resumeAfterId?: string;
  /** The order `resumeAfterId` was recorded in; it only applies to that order. Older saves mean 'newest'. */
  resumeOrder?: SortOrder;
}

export interface SessionProgress {
  reviewed: number;
  total: number;
  kept: number;
  toDelete: number;
}

export interface PersistedSessionV1 {
  version: 1;
  hasCompletedOnboarding: boolean;
  selectedCollectionId: string;
  decisions: Record<string, SwipeAction>;
  collectionProgress: Record<string, CollectionProgress>;
  undoStacks: Record<string, SwipeDecision[]>;
  assetCache: Record<string, PhotoAsset>;
}

export interface PersistedSession extends Omit<PersistedSessionV1, 'version'> {
  version: 2;
  customSources: Record<string, CustomSource>;
  activity: SessionActivity;
  /** Missing in sessions saved before the order could be changed; read as 'newest'. */
  sortOrder?: SortOrder;
}

export type DeleteOutcome =
  | { status: 'success'; deletedIds: string[]; heldBackIds: string[] }
  | { status: 'partial'; deletedIds: string[]; remainingIds: string[]; heldBackIds: string[] }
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
