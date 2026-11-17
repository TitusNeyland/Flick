export type MediaKind = 'photo' | 'video';

/** One row of the local media index. Mirrors what PhotoKit / MediaStore report; never pixels. */
export interface MediaAsset {
  id: string;
  uri: string;
  mediaType: MediaKind;
  width: number;
  height: number;
  /** Seconds; 0 for photos. */
  duration: number;
  /** Milliseconds since epoch. */
  creationTime: number;
  modificationTime: number;
  filename: string;
  subtypes: string[];
  isFavorite: boolean;
  isScreenshot: boolean;
  isScreenRecording: boolean;
  /** Bytes reported by Photos, or `null` while unmeasured / unavailable. */
  fileSize: number | null;
  /** Live Photo motion bytes, tracked separately so stills are not over-counted. */
  pairedVideoSize: number | null;
  /** When Flick first indexed this asset (ms). 0 for rows indexed before discovery tracking. */
  firstSeenAt: number;
}

export type AnalysisStatus = 'ok' | 'unavailable' | 'missing';

export interface MediaAnalysis {
  assetId: string;
  modificationTime: number;
  version: number;
  status: AnalysisStatus;
  dhash: string | null;
  sharpness: number | null;
  sharpnessMaxTile: number | null;
  meanLuma: number | null;
  darkClip: number | null;
  brightClip: number | null;
  hasFeaturePrint: boolean;
  printRevision: number | null;
  contentHash: string | null;
  hashStatus: 'ok' | 'unavailable' | null;
  /** Vision document-segmentation confidence, 0-1. `null` when not measured. */
  documentConfidence: number | null;
}

export type DuplicateKind = 'exact' | 'near';

export interface DuplicateGroup {
  id: string;
  kind: DuplicateKind;
  assetIds: string[];
  suggestedKeeperId: string;
  /** Bytes freed by removing every non-keeper; `null` when any size is unknown. */
  reclaimableBytes: number | null;
}

export type QualitySignal = 'sharper' | 'higherResolution' | 'betterExposure';

export interface QualityAssessment {
  assetId: string;
  signals: QualitySignal[];
}

/** `burst` is a rapid sequence (every shot within two seconds of the next); `similar` is looser. */
export type SimilarKind = 'burst' | 'similar';

export interface SimilarPhotoGroup {
  id: string;
  kind: SimilarKind;
  assetIds: string[];
  startTime: number;
  endTime: number;
  suggestion: QualityAssessment | null;
}

export interface ProtectedAsset {
  assetId: string;
  protectedAt: number;
}

export interface PhotoCollection {
  id: string;
  name: string;
  coverAssetId: string | null;
  createdAt: number;
  updatedAt: number;
  syncedAlbumId: string | null;
  assetIds: string[];
}

export type DeletionStatus = 'success' | 'partial' | 'failed';

export interface DeletionBatch {
  requestedIds: string[];
  excludedProtectedIds: string[];
}

export interface DeletionResult {
  status: DeletionStatus;
  deletedIds: string[];
  remainingIds: string[];
}

export interface SessionActivity {
  startedAt: number;
  reviewed: number;
  kept: number;
  markedForDeletion: number;
  sourceTitles: string[];
  /** Photos kept during this cleanup, newest decision last. Feeds Keeper Studio. */
  keptIds: string[];
}

export interface CleanupHistoryEntry {
  id: string;
  createdAt: number;
  startedAt: number;
  sources: string[];
  reviewed: number;
  kept: number;
  selected: number;
  deleted: number;
  failed: number;
  /** Sum of the measured sizes of deleted items. */
  bytesRemoved: number;
  /** Deleted items whose size was never measured, so `bytesRemoved` is a lower bound. */
  unsized: number;
  status: DeletionStatus;
  deletedIds: string[];
}

export type GoalKind = 'review' | 'screenshots' | 'session';

export interface CleanupGoal {
  id: string;
  kind: GoalKind;
  target: number;
  baseline: number;
  progress: number;
  createdAt: number;
  completedAt: number | null;
}

export type BlurSensitivity = 'conservative' | 'balanced' | 'sensitive';
export type SimilaritySensitivity = 'strict' | 'balanced' | 'loose';

/** A Shot Showdown outcome for one similar-photo group. */
export interface ShowdownResult {
  groupId: string;
  keeperIds: string[];
  loserIds: string[];
  decidedAt: number;
}

export type RecipeSort = 'newest' | 'oldest' | 'largest' | 'longest';

/** A user-built cleanup, saved locally and replayed against the live index. */
export interface CustomRecipe {
  id: string;
  name: string;
  mediaTypes: MediaKind[];
  /** Photos album to draw from; `null` means the whole library. */
  albumId: string | null;
  albumTitle: string | null;
  /** Inclusive capture-time range in ms; `null` means any time. */
  range: { start: number; end: number } | null;
  sort: RecipeSort;
  /** `null` means every matching item. */
  limit: number | null;
  includeReviewed: boolean;
  respectProtection: boolean;
  createdAt: number;
  updatedAt: number;
}
