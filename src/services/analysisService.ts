import { FlickVision } from '@modules/flick-vision';

import { analysisRepo, distanceRepo, mediaRepo, ocrRepo } from '@/db/repositories';
import type { Db } from '@/db/types';
import { hashCandidates } from '@/domain/duplicates';
import { pairKey } from '@/domain/hash';
import { runInBatches, type CancelToken, type JobOutcome } from '@/domain/jobs';
import { pairsNeedingDistance } from '@/domain/similarity';
import type { MediaAsset } from '@/domain/types';

/**
 * Bump when the native analysis output changes so cached rows are recomputed.
 * 2: adds document-segmentation confidence.
 */
export const ANALYSIS_VERSION = 2;

export type ScanStage = 'library' | 'sizes' | 'images' | 'similarity' | 'duplicates' | 'text' | 'albums';

export interface StageProgress {
  stage: ScanStage;
  done: number;
  total: number;
}

export interface PipelineOptions {
  token: CancelToken;
  onProgress: (progress: StageProgress) => void;
  shouldYield: () => boolean;
}

export const nativeAnalysisAvailable = FlickVision !== null;

export async function measureSizes(db: Db, options: PipelineOptions): Promise<JobOutcome> {
  const vision = FlickVision;
  if (!vision) {
    return 'done';
  }
  const ids = await mediaRepo.idsNeedingSize(db);
  return runInBatches(
    ids,
    async (batch) => {
      const details = await vision.getAssetDetails(batch);
      await mediaRepo.saveSizes(
        db,
        details
          .filter((row) => row.exists)
          .map((row) => ({
            id: row.id,
            fileSize: row.fileSize ?? null,
            pairedVideoSize: row.pairedVideoSize ?? null,
            isFavorite: row.isFavorite,
          })),
      );
    },
    {
      token: options.token,
      batchSize: 150,
      shouldYield: options.shouldYield,
      onProgress: (done, total) => options.onProgress({ stage: 'sizes', done, total }),
    },
  );
}

export async function analyzeImages(
  db: Db,
  assetsById: ReadonlyMap<string, MediaAsset>,
  options: PipelineOptions,
): Promise<JobOutcome> {
  const vision = FlickVision;
  if (!vision) {
    return 'done';
  }
  const ids = await analysisRepo.idsNeedingAnalysis(db, ANALYSIS_VERSION);
  return runInBatches(
    ids,
    async (batch) => {
      const results = await vision.analyzeImages(batch);
      const now = Date.now();
      await analysisRepo.save(
        db,
        results.map((row) => ({
          assetId: row.id,
          modificationTime: assetsById.get(row.id)?.modificationTime ?? 0,
          version: ANALYSIS_VERSION,
          status: row.status,
          dhash: row.dhash ?? null,
          sharpness: row.sharpness ?? null,
          sharpnessMaxTile: row.sharpnessMaxTile ?? null,
          meanLuma: row.meanLuma ?? null,
          darkClip: row.darkClip ?? null,
          brightClip: row.brightClip ?? null,
          hasFeaturePrint: row.hasFeaturePrint === true,
          printRevision: row.printRevision ?? null,
          documentConfidence: row.documentConfidence ?? null,
          analyzedAt: now,
        })),
      );
    },
    {
      token: options.token,
      batchSize: 8,
      shouldYield: options.shouldYield,
      onProgress: (done, total) => options.onProgress({ stage: 'images', done, total }),
    },
  );
}

export async function computeSimilarity(
  db: Db,
  assets: readonly MediaAsset[],
  options: PipelineOptions,
): Promise<JobOutcome> {
  const vision = FlickVision;
  if (!vision) {
    return 'done';
  }
  const [analyses, known] = await Promise.all([analysisRepo.all(db), distanceRepo.knownPairs(db)]);
  const pairs = pairsNeedingDistance(assets, analyses, known);
  return runInBatches(
    pairs,
    async (batch) => {
      const rows = await vision.featurePrintDistances(batch);
      await distanceRepo.save(
        db,
        rows.map((row) => ({ pair: pairKey(row.a, row.b), distance: row.distance ?? null })),
      );
    },
    {
      token: options.token,
      batchSize: 200,
      shouldYield: options.shouldYield,
      onProgress: (done, total) => options.onProgress({ stage: 'similarity', done, total }),
    },
  );
}

export async function hashDuplicateCandidates(
  db: Db,
  assets: readonly MediaAsset[],
  options: PipelineOptions,
): Promise<JobOutcome> {
  const vision = FlickVision;
  if (!vision) {
    return 'done';
  }
  const analyses = await analysisRepo.all(db);
  const ids = hashCandidates(assets, analyses).filter((id) => analyses.has(id));
  return runInBatches(
    ids,
    async (batch) => {
      const rows = await vision.hashOriginals(batch);
      await analysisRepo.saveHashes(
        db,
        rows
          .filter((row) => row.status !== 'missing')
          .map((row) => ({
            id: row.id,
            hash: row.hash ?? null,
            status: row.status === 'ok' ? 'ok' : 'unavailable',
          })),
      );
    },
    {
      token: options.token,
      batchSize: 6,
      shouldYield: options.shouldYield,
      onProgress: (done, total) => options.onProgress({ stage: 'duplicates', done, total }),
    },
  );
}

/** Runs Vision text recognition over screenshots only. Text never leaves the device. */
export async function indexScreenshotText(
  db: Db,
  assetsById: ReadonlyMap<string, MediaAsset>,
  options: PipelineOptions,
): Promise<JobOutcome> {
  const vision = FlickVision;
  if (!vision) {
    return 'done';
  }
  const ids = await ocrRepo.idsNeedingText(db);
  return runInBatches(
    ids,
    async (batch) => {
      const rows = await vision.recognizeText(batch);
      await ocrRepo.save(
        db,
        rows
          .filter((row) => row.status !== 'missing')
          .map((row) => ({
            id: row.id,
            modTime: assetsById.get(row.id)?.modificationTime ?? 0,
            status: row.status,
            text: row.text ?? '',
          })),
      );
    },
    {
      token: options.token,
      batchSize: 4,
      shouldYield: options.shouldYield,
      onProgress: (done, total) => options.onProgress({ stage: 'text', done, total }),
    },
  );
}

/** Presents the system share sheet for several library items. Needs the iOS build. */
export async function shareAssets(ids: string[]): Promise<{ shared: number; failedIds: string[] } | null> {
  const vision = FlickVision;
  if (!vision || ids.length === 0) {
    return null;
  }
  return vision.shareAssets(ids);
}
