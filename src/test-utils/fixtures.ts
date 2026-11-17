import type { MediaAnalysis, MediaAsset } from '@/domain/types';
import type { PhotoAsset } from '@/types';

export const BASE_TIME = new Date(2024, 5, 15, 12, 0, 0).getTime();

export function makeAsset(id: string, overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id,
    uri: `ph://${id}`,
    mediaType: 'photo',
    width: 4032,
    height: 3024,
    duration: 0,
    creationTime: BASE_TIME,
    modificationTime: BASE_TIME,
    filename: `${id}.heic`,
    subtypes: [],
    isFavorite: false,
    isScreenshot: false,
    isScreenRecording: false,
    fileSize: 2_000_000,
    pairedVideoSize: null,
    firstSeenAt: BASE_TIME,
    ...overrides,
  };
}

export function makePhoto(id: string, overrides: Partial<PhotoAsset> = {}): PhotoAsset {
  return {
    id,
    uri: `ph://${id}`,
    width: 4032,
    height: 3024,
    filename: `${id}.heic`,
    creationTime: BASE_TIME,
    mediaType: 'photo',
    ...overrides,
  };
}

export function makeAnalysis(assetId: string, overrides: Partial<MediaAnalysis> = {}): MediaAnalysis {
  return {
    assetId,
    modificationTime: BASE_TIME,
    version: 1,
    status: 'ok',
    dhash: '0000000000000000',
    sharpness: 200,
    sharpnessMaxTile: 400,
    meanLuma: 0.48,
    darkClip: 0,
    brightClip: 0,
    hasFeaturePrint: false,
    printRevision: null,
    contentHash: null,
    hashStatus: null,
    documentConfidence: null,
    ...overrides,
  };
}

export function analysisMap(...rows: MediaAnalysis[]): Map<string, MediaAnalysis> {
  return new Map(rows.map((row) => [row.assetId, row]));
}
