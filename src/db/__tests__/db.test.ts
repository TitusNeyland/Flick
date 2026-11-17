import { createTestDb } from '@/test-utils/sqljs';

import { getSchemaVersion, LATEST_SCHEMA_VERSION, migrate, MIGRATIONS } from '../migrations';
import { analysisRepo, collectionsRepo, mediaRepo, protectedRepo } from '../repositories';
import type { Db } from '../types';

function input(id: string, creationTime = 1) {
  return {
    id,
    uri: `ph://${id}`,
    mediaType: 'photo' as const,
    width: 10,
    height: 10,
    duration: 0,
    creationTime,
    modificationTime: 5,
    filename: `${id}.jpg`,
    subtypes: [],
    isScreenshot: false,
  };
}

async function tables(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  );
  return rows.map((row) => row.name);
}

describe('database migrations', () => {
  it('creates the full schema on a fresh database', async () => {
    const { db } = await createTestDb();
    expect(await migrate(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(await getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(await tables(db)).toEqual(
      expect.arrayContaining(['media', 'analysis', 'collections', 'collection_items', 'history', 'protected_assets']),
    );
  });

  it('is idempotent and upgrades a v1 database in place without losing rows', async () => {
    const { db } = await createTestDb();
    await migrate(db, MIGRATIONS.slice(0, 1));
    expect(await getSchemaVersion(db)).toBe(1);
    // A row written by Flick 1.x, before the discovery-time column existed.
    await db.runAsync(
      `INSERT INTO media (id, uri, media_type, width, height, duration, creation_time, modification_time, filename, subtypes, is_favorite, is_screenshot, scan_id)
       VALUES ('a', 'ph://a', 'photo', 10, 10, 0, 1, 5, 'a.jpg', '', 0, 0, 1)`,
    );

    await migrate(db);
    await migrate(db);
    expect(await getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect(await mediaRepo.ids(db)).toEqual(['a']);
    const indexes = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'collection_items_asset'",
    );
    expect(indexes).toHaveLength(1);
  });

  it('rolls back a failed migration and leaves the version unchanged', async () => {
    const { db } = await createTestDb();
    await migrate(db, MIGRATIONS.slice(0, 1));
    const broken = [...MIGRATIONS.slice(0, 1), { version: 2, statements: ['CREATE TABLE t (x)', 'NOT VALID SQL'] }];
    await expect(migrate(db, broken)).rejects.toThrow();
    expect(await getSchemaVersion(db)).toBe(1);
    expect(await tables(db)).not.toContain('t');
  });
});

describe('collection membership', () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await migrate(db);
    await collectionsRepo.create(db, 'c1', '  Trip  ', 1);
  });

  it('adds items once and keeps them in most-recent order', async () => {
    await collectionsRepo.addItems(db, 'c1', ['a', 'b'], 10);
    await collectionsRepo.addItems(db, 'c1', ['b', 'c'], 20);
    const [collection] = await collectionsRepo.all(db);
    expect(collection?.name).toBe('Trip');
    expect(collection?.assetIds).toEqual(['c', 'a', 'b']);
    expect(collection?.updatedAt).toBe(20);
  });

  it('clears the cover when its photo leaves the collection', async () => {
    await collectionsRepo.addItems(db, 'c1', ['a', 'b'], 10);
    await collectionsRepo.setCover(db, 'c1', 'a', 11);
    await collectionsRepo.removeItems(db, 'c1', ['b'], 12);
    expect((await collectionsRepo.all(db))[0]?.coverAssetId).toBe('a');
    await collectionsRepo.removeItems(db, 'c1', ['a'], 13);
    expect((await collectionsRepo.all(db))[0]).toMatchObject({ coverAssetId: null, assetIds: [] });
  });

  it('removing a collection never touches the media index', async () => {
    await mediaRepo.upsertMany(db, [input('a')], 1);
    await collectionsRepo.addItems(db, 'c1', ['a'], 10);
    await collectionsRepo.remove(db, 'c1');
    expect(await collectionsRepo.all(db)).toEqual([]);
    expect(await mediaRepo.ids(db)).toEqual(['a']);
  });

  it('prunes memberships, covers and protection for assets removed from the library', async () => {
    await collectionsRepo.addItems(db, 'c1', ['a', 'b'], 10);
    await collectionsRepo.setCover(db, 'c1', 'a', 11);
    await protectedRepo.add(db, ['a', 'b'], 12);
    await collectionsRepo.pruneAssets(db, ['a']);
    expect((await collectionsRepo.all(db))[0]).toMatchObject({ coverAssetId: null, assetIds: ['b'] });
    expect([...(await protectedRepo.all(db)).keys()]).toEqual(['b']);
  });
});

describe('media index reconciliation', () => {
  it('drops rows and analysis for assets not seen in the latest complete scan', async () => {
    const { db } = await createTestDb();
    await migrate(db);
    await mediaRepo.upsertMany(db, [input('a'), input('b')], 1);
    await analysisRepo.save(db, [
      {
        assetId: 'b',
        modificationTime: 5,
        version: 1,
        status: 'ok',
        dhash: null,
        sharpness: null,
        sharpnessMaxTile: null,
        meanLuma: null,
        darkClip: null,
        brightClip: null,
        hasFeaturePrint: false,
        printRevision: null,
        documentConfidence: null,
        analyzedAt: 1,
      },
    ]);
    await mediaRepo.upsertMany(db, [input('a')], 2);
    expect(await mediaRepo.removeUnseen(db, 2)).toEqual(['b']);
    expect(await mediaRepo.ids(db)).toEqual(['a']);
    expect((await analysisRepo.all(db)).size).toBe(0);
  });

  it('treats a size as unmeasured once the asset has been edited', async () => {
    const { db } = await createTestDb();
    await migrate(db);
    await mediaRepo.upsertMany(db, [input('a')], 1);
    await mediaRepo.saveSizes(db, [{ id: 'a', fileSize: 1234, pairedVideoSize: null }]);
    expect((await mediaRepo.all(db))[0]?.fileSize).toBe(1234);

    await mediaRepo.upsertMany(db, [{ ...input('a'), modificationTime: 99 }], 2);
    expect((await mediaRepo.all(db))[0]?.fileSize).toBeNull();
    expect(await mediaRepo.idsNeedingSize(db)).toEqual(['a']);
  });
});
