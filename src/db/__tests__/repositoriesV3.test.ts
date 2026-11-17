import { createTestDb } from '@/test-utils/sqljs';

import { LATEST_SCHEMA_VERSION, migrate, MIGRATIONS } from '../migrations';
import {
  albumItemsRepo,
  analysisRepo,
  customRecipesRepo,
  distanceRepo,
  mediaRepo,
  ocrRepo,
  showdownRepo,
  type AnalysisInput,
} from '../repositories';
import type { Db } from '../types';

function input(id: string, overrides: Partial<Parameters<typeof mediaRepo.upsertMany>[1][number]> = {}) {
  return {
    id,
    uri: `ph://${id}`,
    mediaType: 'photo' as const,
    width: 10,
    height: 10,
    duration: 0,
    creationTime: 1,
    modificationTime: 5,
    filename: `${id}.jpg`,
    subtypes: [],
    isScreenshot: false,
    ...overrides,
  };
}

function analysis(assetId: string, overrides: Partial<AnalysisInput> = {}): AnalysisInput {
  return {
    assetId,
    modificationTime: 5,
    version: 2,
    status: 'ok',
    dhash: 'abcd',
    sharpness: 1,
    sharpnessMaxTile: 2,
    meanLuma: 0.5,
    darkClip: 0,
    brightClip: 0,
    hasFeaturePrint: false,
    printRevision: null,
    documentConfidence: null,
    analyzedAt: 1,
    ...overrides,
  };
}

describe('schema v3', () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await createTestDb());
  });

  it('upgrades a v2 database and keeps rows, giving them a zero discovery time', async () => {
    await migrate(db, MIGRATIONS.slice(0, 2));
    await db.runAsync(
      `INSERT INTO media (id, uri, media_type, width, height, duration, creation_time, modification_time, filename, subtypes, is_favorite, is_screenshot, scan_id)
       VALUES ('legacy', 'ph://legacy', 'photo', 10, 10, 0, 1, 5, 'legacy.jpg', '', 0, 0, 1)`,
    );
    await migrate(db);
    expect(LATEST_SCHEMA_VERSION).toBe(3);
    const [row] = await mediaRepo.all(db);
    expect(row?.id).toBe('legacy');
    expect(row?.firstSeenAt).toBe(0);
  });

  it('records discovery time on insert only and keeps unknown flags on refresh', async () => {
    await migrate(db);
    await mediaRepo.upsertMany(db, [input('a', { isFavorite: true, isScreenRecording: true })], 1, 1000);
    await mediaRepo.upsertMany(db, [input('a', { modificationTime: 9 })], 2, 2000);
    const [row] = await mediaRepo.all(db);
    expect(row).toMatchObject({ firstSeenAt: 1000, modificationTime: 9, isFavorite: true, isScreenRecording: true });

    await mediaRepo.upsertMany(db, [input('a', { isFavorite: false })], 3, 3000);
    expect((await mediaRepo.all(db))[0]?.isFavorite).toBe(false);
    // Brand-new rows with unknown flags land as plain false, never as the sentinel.
    await mediaRepo.upsertMany(db, [input('b')], 3, 3000);
    const b = (await mediaRepo.all(db)).find((r) => r.id === 'b');
    expect(b).toMatchObject({ isFavorite: false, isScreenRecording: false, firstSeenAt: 3000 });
  });

  it('writes sizes, analysis, hashes, distances and text in multi-row batches', async () => {
    await migrate(db);
    const many = Array.from({ length: 450 }, (_, i) => input(`m${i}`));
    await mediaRepo.upsertMany(db, many, 1);
    expect(await mediaRepo.count(db)).toBe(450);

    await mediaRepo.saveSizes(
      db,
      many.map((m, i) => ({ id: m.id, fileSize: i, pairedVideoSize: null, isFavorite: i === 3 })),
    );
    const sized = await mediaRepo.all(db);
    expect(sized.find((r) => r.id === 'm7')?.fileSize).toBe(7);
    expect(sized.find((r) => r.id === 'm3')?.isFavorite).toBe(true);
    expect(await mediaRepo.idsNeedingSize(db)).toEqual([]);

    await analysisRepo.save(db, many.map((m) => analysis(m.id, { documentConfidence: 0.9 })));
    const analyses = await analysisRepo.all(db);
    expect(analyses.size).toBe(450);
    expect(analyses.get('m1')?.documentConfidence).toBe(0.9);
    expect(await analysisRepo.idsNeedingAnalysis(db, 2)).toEqual([]);
    expect(await analysisRepo.idsNeedingAnalysis(db, 3)).toHaveLength(450);

    await analysisRepo.saveHashes(db, [
      { id: 'm1', hash: 'h1', status: 'ok' },
      { id: 'm2', hash: null, status: 'unavailable' },
    ]);
    const hashed = await analysisRepo.all(db);
    expect(hashed.get('m1')).toMatchObject({ contentHash: 'h1', hashStatus: 'ok' });
    expect(hashed.get('m2')).toMatchObject({ contentHash: null, hashStatus: 'unavailable' });
    // Re-saving analysis for an unchanged edit keeps the content hash.
    await analysisRepo.save(db, [analysis('m1')]);
    expect((await analysisRepo.all(db)).get('m1')?.contentHash).toBe('h1');

    await distanceRepo.save(db, [
      { pair: 'a|b', distance: 0.2 },
      { pair: 'a|c', distance: 25 },
      { pair: 'a|d', distance: null },
    ]);
    expect([...(await distanceRepo.near(db, 18)).entries()]).toEqual([['a|b', 0.2]]);
    expect((await distanceRepo.knownPairs(db)).size).toBe(3);

    await ocrRepo.save(db, [
      { id: 'm1', modTime: 5, status: 'ok', text: 'Receipt total $12.00' },
      { id: 'm2', modTime: 5, status: 'ok', text: '' },
      { id: 'm3', modTime: 1, status: 'ok', text: 'stale' },
    ]);
    expect(await ocrRepo.textLengths(db)).toEqual(new Map([['m1', 20], ['m2', 0]]));
    expect((await ocrRepo.allText(db)).map((row) => row.id)).toEqual(['m1']);
    expect((await ocrRepo.search(db, 'receipt total')).map((row) => row.id)).toEqual(['m1']);
  });

  it('stores Showdown results, custom recipes and album memberships', async () => {
    await migrate(db);
    await showdownRepo.save(db, { groupId: 'g1', keeperIds: ['a'], loserIds: ['b', 'c'], decidedAt: 9 });
    expect((await showdownRepo.all(db)).get('g1')).toEqual({ groupId: 'g1', keeperIds: ['a'], loserIds: ['b', 'c'], decidedAt: 9 });
    await showdownRepo.remove(db, 'g1');
    expect((await showdownRepo.all(db)).size).toBe(0);

    await customRecipesRepo.save(db, {
      id: 'r1',
      name: ' Trip videos ',
      mediaTypes: ['video'],
      albumId: 'alb',
      albumTitle: 'Trip',
      range: { start: 1, end: 2 },
      sort: 'largest',
      limit: 50,
      includeReviewed: false,
      respectProtection: true,
      createdAt: 1,
      updatedAt: 2,
    });
    const [saved] = await customRecipesRepo.all(db);
    expect(saved).toMatchObject({ id: 'r1', name: 'Trip videos', mediaTypes: ['video'], albumId: 'alb', sort: 'largest', limit: 50 });
    await customRecipesRepo.remove(db, 'r1');
    expect(await customRecipesRepo.all(db)).toEqual([]);

    await albumItemsRepo.replaceAlbum(db, 'alb1', ['x', 'y']);
    await albumItemsRepo.replaceAlbum(db, 'alb2', ['y']);
    expect(await albumItemsRepo.all(db)).toEqual(new Map([['x', ['alb1']], ['y', ['alb1', 'alb2']]]));
    await albumItemsRepo.replaceAlbum(db, 'alb1', ['z']);
    expect((await albumItemsRepo.all(db)).get('x')).toBeUndefined();
    await albumItemsRepo.dropAlbumsExcept(db, ['alb2']);
    expect(await albumItemsRepo.all(db)).toEqual(new Map([['y', ['alb2']]]));
    await mediaRepo.upsertMany(db, [input('y')], 1);
    await mediaRepo.removeMany(db, ['y']);
    expect((await albumItemsRepo.all(db)).size).toBe(0);
  });
});
