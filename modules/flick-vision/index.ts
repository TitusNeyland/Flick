import { requireOptionalNativeModule } from 'expo';

export interface NativeAssetDetails {
  id: string;
  exists: boolean;
  isFavorite?: boolean;
  /** Bytes of every non-paired resource (original plus any saved edit), as reported by Photos. */
  fileSize?: number;
  /** Bytes of the Live Photo motion component, kept separate from the still image. */
  pairedVideoSize?: number;
}

export interface NativeImageAnalysis {
  id: string;
  status: 'ok' | 'unavailable' | 'missing';
  sharpness?: number;
  sharpnessMaxTile?: number;
  meanLuma?: number;
  darkClip?: number;
  brightClip?: number;
  dhash?: string;
  hasFeaturePrint?: boolean;
  printRevision?: number;
  /** Confidence (0-1) from Vision's document segmentation; absent when the request failed. */
  documentConfidence?: number;
}

export interface NativeDistance {
  a: string;
  b: string;
  distance?: number;
}

export interface NativeContentHash {
  id: string;
  status: 'ok' | 'unavailable' | 'missing';
  hash?: string;
}

export interface NativeRecognizedText {
  id: string;
  status: 'ok' | 'unavailable' | 'missing' | 'failed';
  text?: string;
}

export interface NativeShareOutcome {
  /** Number of items handed to the share sheet. */
  shared: number;
  /** Ids that could not be exported (for example iCloud-only originals). */
  failedIds: string[];
}

interface FlickVisionNativeModule {
  getAssetDetails(ids: string[]): Promise<NativeAssetDetails[]>;
  analyzeImages(ids: string[]): Promise<NativeImageAnalysis[]>;
  featurePrintDistances(pairs: [string, string][]): Promise<NativeDistance[]>;
  hashOriginals(ids: string[]): Promise<NativeContentHash[]>;
  recognizeText(ids: string[]): Promise<NativeRecognizedText[]>;
  clearFeaturePrints(): Promise<boolean>;
  /** Exports the originals to a temporary folder and presents the system share sheet. */
  shareAssets(ids: string[]): Promise<NativeShareOutcome>;
  /** Presents an App Store page inside the app (StoreKit). "unavailable" means fall back to a link. */
  showStoreProduct(itemId: string): Promise<'shown' | 'unavailable'>;
  /**
   * Copies a library video into Flick's caches and returns its `file://` URI, or `null` (not a
   * video, in iCloud while `allowNetwork` is false, or the copy failed). Only the latest copy is kept.
   */
  exportVideo(id: string, allowNetwork: boolean): Promise<string | null>;
}

/** `null` in Expo Go, on Android, and on web: the module only ships in iOS development builds. */
export const FlickVision = requireOptionalNativeModule<FlickVisionNativeModule>('FlickVision');

export const isFlickVisionAvailable = FlickVision !== null;
