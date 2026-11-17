import type {
  CleanupGoal,
  CleanupHistoryEntry,
  CustomRecipe,
  MediaAnalysis,
  MediaAsset,
  PhotoCollection,
  ShowdownResult,
} from '@/domain/types';

import type { BindValue, Db } from './types';

const CHUNK = 400;
/** Keeps multi-row statements well under SQLite's bound-parameter limit. */
const MAX_PARAMS = 1800;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function placeholders(count: number): string {
  return new Array(count).fill('?').join(',');
}

/** `(?,?,?),(?,?,?)` for `rows` rows of `width` columns. */
function tuples(rows: number, width: number): string {
  const tuple = `(${placeholders(width)})`;
  return new Array(rows).fill(tuple).join(',');
}

/**
 * Runs `build(batch)` for slices of `rows` sized so each statement binds at most `MAX_PARAMS`
 * values. One transaction wraps the whole write, so a cancelled scan never leaves half a batch.
 */
async function writeRows<T>(
  db: Db,
  rows: readonly T[],
  paramsPerRow: number,
  build: (batch: T[]) => { sql: string; params: BindValue[] },
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  const perStatement = Math.max(1, Math.floor(MAX_PARAMS / paramsPerRow));
  await db.withTransactionAsync(async () => {
    for (const batch of chunks(rows, perStatement)) {
      const { sql, params } = build(batch);
      await db.runAsync(sql, params);
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Media index

interface MediaRow {
  id: string;
  uri: string;
  media_type: string;
  width: number;
  height: number;
  duration: number;
  creation_time: number;
  modification_time: number;
  filename: string;
  subtypes: string;
  is_favorite: number;
  is_screenshot: number;
  is_screen_recording: number;
  file_size: number | null;
  paired_size: number | null;
  size_mod_time: number | null;
  first_seen_at: number;
}

function toMediaAsset(row: MediaRow): MediaAsset {
  const sizeFresh = row.size_mod_time === row.modification_time;
  return {
    id: row.id,
    uri: row.uri,
    mediaType: row.media_type === 'video' ? 'video' : 'photo',
    width: row.width,
    height: row.height,
    duration: row.duration,
    creationTime: row.creation_time,
    modificationTime: row.modification_time,
    filename: row.filename,
    subtypes: row.subtypes ? row.subtypes.split(',') : [],
    isFavorite: row.is_favorite === 1,
    isScreenshot: row.is_screenshot === 1,
    isScreenRecording: row.is_screen_recording === 1,
    fileSize: sizeFresh ? row.file_size : null,
    pairedVideoSize: sizeFresh ? row.paired_size : null,
    firstSeenAt: row.first_seen_at ?? 0,
  };
}

export type IndexedMediaInput = Omit<
  MediaAsset,
  'fileSize' | 'pairedVideoSize' | 'isFavorite' | 'isScreenRecording' | 'firstSeenAt'
> & { isFavorite?: boolean; isScreenRecording?: boolean };

const MEDIA_UPSERT_COLUMNS = 15;

export const mediaRepo = {
  /**
   * Inserts or refreshes index rows. `first_seen_at` is only written on insert, and favorite /
   * screen-recording flags are only overwritten when the input actually knows them.
   */
  async upsertMany(
    db: Db,
    assets: readonly IndexedMediaInput[],
    scanId: number,
    now = Date.now(),
  ): Promise<void> {
    if (assets.length === 0) {
      return;
    }
    const perStatement = Math.floor(MAX_PARAMS / MEDIA_UPSERT_COLUMNS);
    await db.withTransactionAsync(async () => {
      for (const batch of chunks(assets, perStatement)) {
        await db.runAsync(
          `INSERT INTO media (id, uri, media_type, width, height, duration, creation_time,
              modification_time, filename, subtypes, is_favorite, is_screenshot,
              is_screen_recording, scan_id, first_seen_at)
            VALUES ${tuples(batch.length, MEDIA_UPSERT_COLUMNS)}
            ON CONFLICT(id) DO UPDATE SET
              uri = excluded.uri,
              media_type = excluded.media_type,
              width = excluded.width,
              height = excluded.height,
              duration = excluded.duration,
              creation_time = excluded.creation_time,
              modification_time = excluded.modification_time,
              filename = excluded.filename,
              subtypes = excluded.subtypes,
              is_favorite = CASE WHEN excluded.is_favorite >= 0 THEN excluded.is_favorite ELSE media.is_favorite END,
              is_screenshot = excluded.is_screenshot,
              is_screen_recording = CASE WHEN excluded.is_screen_recording >= 0
                THEN excluded.is_screen_recording ELSE media.is_screen_recording END,
              scan_id = excluded.scan_id`,
          batch.flatMap((asset) => [
            asset.id,
            asset.uri,
            asset.mediaType,
            asset.width,
            asset.height,
            asset.duration,
            asset.creationTime,
            asset.modificationTime,
            asset.filename,
            asset.subtypes.join(','),
            // -1 means "unknown, keep what we have"; a freshly inserted row becomes 0 below.
            asset.isFavorite === undefined ? -1 : asset.isFavorite ? 1 : 0,
            asset.isScreenshot ? 1 : 0,
            asset.isScreenRecording === undefined ? -1 : asset.isScreenRecording ? 1 : 0,
            scanId,
            now,
          ]),
        );
      }
      await db.runAsync('UPDATE media SET is_favorite = 0 WHERE is_favorite < 0');
      await db.runAsync('UPDATE media SET is_screen_recording = 0 WHERE is_screen_recording < 0');
    });
  },

  async all(db: Db): Promise<MediaAsset[]> {
    const rows = await db.getAllAsync<MediaRow>('SELECT * FROM media ORDER BY creation_time DESC');
    return rows.map(toMediaAsset);
  },

  async ids(db: Db): Promise<string[]> {
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM media');
    return rows.map((row) => row.id);
  },

  async count(db: Db): Promise<number> {
    const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM media');
    return row?.n ?? 0;
  },

  /** The newest modification time in the index, used to find assets edited since the last scan. */
  async maxModificationTime(db: Db): Promise<number> {
    const row = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(modification_time) AS m FROM media');
    return row?.m ?? 0;
  },

  async removeMany(db: Db, ids: readonly string[]): Promise<void> {
    for (const part of chunks(ids)) {
      const marks = placeholders(part.length);
      await db.runAsync(`DELETE FROM media WHERE id IN (${marks})`, part);
      await db.runAsync(`DELETE FROM analysis WHERE asset_id IN (${marks})`, part);
      await db.runAsync(`DELETE FROM ocr WHERE asset_id IN (${marks})`, part);
      await db.runAsync(`DELETE FROM album_items WHERE asset_id IN (${marks})`, part);
    }
  },

  async setFlag(
    db: Db,
    column: 'is_favorite' | 'is_screen_recording' | 'is_screenshot',
    ids: readonly string[],
    resetOthers: boolean,
  ): Promise<void> {
    await db.withTransactionAsync(async () => {
      if (resetOthers) {
        await db.runAsync(`UPDATE media SET ${column} = 0`);
      }
      for (const part of chunks(ids)) {
        await db.runAsync(
          `UPDATE media SET ${column} = 1 WHERE id IN (${placeholders(part.length)})`,
          part,
        );
      }
    });
  },

  async idsNeedingSize(db: Db): Promise<string[]> {
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM media
       WHERE size_mod_time IS NULL OR size_mod_time != modification_time
       ORDER BY creation_time DESC`,
    );
    return rows.map((row) => row.id);
  },

  async saveSizes(
    db: Db,
    rows: readonly { id: string; fileSize: number | null; pairedVideoSize: number | null; isFavorite?: boolean }[],
  ): Promise<void> {
    await writeRows(db, rows, 4, (batch) => ({
      sql: `WITH v(id, fs, ps, fav) AS (VALUES ${tuples(batch.length, 4)})
            UPDATE media SET
              file_size = (SELECT fs FROM v WHERE v.id = media.id),
              paired_size = (SELECT ps FROM v WHERE v.id = media.id),
              size_mod_time = modification_time,
              is_favorite = COALESCE((SELECT fav FROM v WHERE v.id = media.id), is_favorite)
            WHERE id IN (SELECT id FROM v)`,
      params: batch.flatMap((row) => [
        row.id,
        row.fileSize,
        row.pairedVideoSize,
        row.isFavorite === undefined ? null : row.isFavorite ? 1 : 0,
      ]),
    }));
  },

  async removeUnseen(db: Db, scanId: number): Promise<string[]> {
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM media WHERE scan_id != ?', [
      scanId,
    ]);
    const ids = rows.map((row) => row.id);
    await mediaRepo.removeMany(db, ids);
    return ids;
  },
};

// ---------------------------------------------------------------------------------------------
// Analysis cache

interface AnalysisRow {
  asset_id: string;
  mod_time: number;
  version: number;
  status: string;
  dhash: string | null;
  sharpness: number | null;
  sharpness_max: number | null;
  mean_luma: number | null;
  dark_clip: number | null;
  bright_clip: number | null;
  has_print: number;
  print_revision: number | null;
  content_hash: string | null;
  hash_status: string | null;
  doc_conf: number | null;
}

function toAnalysis(row: AnalysisRow): MediaAnalysis {
  return {
    assetId: row.asset_id,
    modificationTime: row.mod_time,
    version: row.version,
    status: row.status === 'ok' ? 'ok' : row.status === 'missing' ? 'missing' : 'unavailable',
    dhash: row.dhash,
    sharpness: row.sharpness,
    sharpnessMaxTile: row.sharpness_max,
    meanLuma: row.mean_luma,
    darkClip: row.dark_clip,
    brightClip: row.bright_clip,
    hasFeaturePrint: row.has_print === 1,
    printRevision: row.print_revision,
    contentHash: row.content_hash,
    hashStatus: row.hash_status === 'ok' ? 'ok' : row.hash_status === 'unavailable' ? 'unavailable' : null,
    documentConfidence: row.doc_conf ?? null,
  };
}

export type AnalysisInput = Omit<MediaAnalysis, 'contentHash' | 'hashStatus'> & { analyzedAt: number };

const ANALYSIS_COLUMNS = 14;

export const analysisRepo = {
  async all(db: Db): Promise<Map<string, MediaAnalysis>> {
    const rows = await db.getAllAsync<AnalysisRow>('SELECT * FROM analysis');
    return new Map(rows.map((row) => [row.asset_id, toAnalysis(row)]));
  },

  /** Photos with no analysis, or analysis from an older edit or older pipeline version. */
  async idsNeedingAnalysis(db: Db, version: number): Promise<string[]> {
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT m.id AS id FROM media m
       LEFT JOIN analysis a ON a.asset_id = m.id
       WHERE m.media_type = 'photo'
         AND (a.asset_id IS NULL OR a.mod_time != m.modification_time OR a.version < ?)
       ORDER BY m.creation_time DESC`,
      [version],
    );
    return rows.map((row) => row.id);
  },

  async save(db: Db, rows: readonly AnalysisInput[]): Promise<void> {
    await writeRows(db, rows, ANALYSIS_COLUMNS, (batch) => ({
      sql: `INSERT INTO analysis (asset_id, mod_time, version, status, dhash, sharpness, sharpness_max,
              mean_luma, dark_clip, bright_clip, has_print, print_revision, analyzed_at, doc_conf)
            VALUES ${tuples(batch.length, ANALYSIS_COLUMNS)}
            ON CONFLICT(asset_id) DO UPDATE SET
              mod_time = excluded.mod_time, version = excluded.version, status = excluded.status,
              dhash = excluded.dhash, sharpness = excluded.sharpness,
              sharpness_max = excluded.sharpness_max, mean_luma = excluded.mean_luma,
              dark_clip = excluded.dark_clip, bright_clip = excluded.bright_clip,
              has_print = excluded.has_print, print_revision = excluded.print_revision,
              analyzed_at = excluded.analyzed_at, doc_conf = excluded.doc_conf,
              content_hash = CASE WHEN analysis.mod_time = excluded.mod_time THEN analysis.content_hash ELSE NULL END,
              hash_status = CASE WHEN analysis.mod_time = excluded.mod_time THEN analysis.hash_status ELSE NULL END`,
      params: batch.flatMap((row) => [
        row.assetId,
        row.modificationTime,
        row.version,
        row.status,
        row.dhash,
        row.sharpness,
        row.sharpnessMaxTile,
        row.meanLuma,
        row.darkClip,
        row.brightClip,
        row.hasFeaturePrint ? 1 : 0,
        row.printRevision,
        row.analyzedAt,
        row.documentConfidence,
      ]),
    }));
  },

  async saveHashes(
    db: Db,
    rows: readonly { id: string; hash: string | null; status: 'ok' | 'unavailable' }[],
  ): Promise<void> {
    await writeRows(db, rows, 3, (batch) => ({
      sql: `WITH v(id, h, st) AS (VALUES ${tuples(batch.length, 3)})
            UPDATE analysis SET
              content_hash = (SELECT h FROM v WHERE v.id = analysis.asset_id),
              hash_status = (SELECT st FROM v WHERE v.id = analysis.asset_id)
            WHERE asset_id IN (SELECT id FROM v)`,
      params: batch.flatMap((row) => [row.id, row.hash, row.status]),
    }));
  },

  async clear(db: Db): Promise<void> {
    await db.execAsync('DELETE FROM analysis; DELETE FROM pair_distance;');
  },
};

export const distanceRepo = {
  /**
   * Distances at or below `maxDistance`. Far pairs are never similar at any sensitivity, so the
   * UI only needs the near ones; on a large library this is a small fraction of the table.
   */
  async near(db: Db, maxDistance: number): Promise<Map<string, number>> {
    const rows = await db.getAllAsync<{ pair: string; distance: number }>(
      'SELECT pair, distance FROM pair_distance WHERE distance IS NOT NULL AND distance <= ?',
      [maxDistance],
    );
    return new Map(rows.map((row) => [row.pair, row.distance]));
  },

  async knownPairs(db: Db): Promise<Set<string>> {
    const rows = await db.getAllAsync<{ pair: string }>('SELECT pair FROM pair_distance');
    return new Set(rows.map((row) => row.pair));
  },

  async save(db: Db, rows: readonly { pair: string; distance: number | null }[]): Promise<void> {
    await writeRows(db, rows, 2, (batch) => ({
      sql: `INSERT OR REPLACE INTO pair_distance (pair, distance) VALUES ${tuples(batch.length, 2)}`,
      params: batch.flatMap((row) => [row.pair, row.distance]),
    }));
  },
};

// ---------------------------------------------------------------------------------------------
// Screenshot text

export interface OcrHit {
  id: string;
  text: string;
}

export const ocrRepo = {
  async idsNeedingText(db: Db): Promise<string[]> {
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT m.id AS id FROM media m
       LEFT JOIN ocr o ON o.asset_id = m.id
       WHERE m.is_screenshot = 1 AND (o.asset_id IS NULL OR o.mod_time != m.modification_time)
       ORDER BY m.creation_time DESC`,
    );
    return rows.map((row) => row.id);
  },

  async save(
    db: Db,
    rows: readonly { id: string; modTime: number; status: string; text: string }[],
    now = Date.now(),
  ): Promise<void> {
    await writeRows(db, rows, 5, (batch) => ({
      sql: `INSERT OR REPLACE INTO ocr (asset_id, mod_time, status, text, indexed_at)
            VALUES ${tuples(batch.length, 5)}`,
      params: batch.flatMap((row) => [row.id, row.modTime, row.status, row.text, now]),
    }));
  },

  async indexedCount(db: Db): Promise<number> {
    const row = await db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ocr o JOIN media m ON m.id = o.asset_id AND m.modification_time = o.mod_time`,
    );
    return row?.n ?? 0;
  },

  /** Character count of recognised text per screenshot that is indexed and up to date. */
  async textLengths(db: Db): Promise<Map<string, number>> {
    const rows = await db.getAllAsync<{ id: string; n: number }>(
      `SELECT o.asset_id AS id, LENGTH(o.text) AS n FROM ocr o
       JOIN media m ON m.id = o.asset_id AND m.modification_time = o.mod_time
       WHERE o.status = 'ok'`,
    );
    return new Map(rows.map((row) => [row.id, row.n]));
  },

  /** Every indexed screenshot with its text, newest first. Used to classify by content. */
  async allText(db: Db): Promise<OcrHit[]> {
    return db.getAllAsync<OcrHit>(
      `SELECT o.asset_id AS id, o.text AS text FROM ocr o
       JOIN media m ON m.id = o.asset_id AND m.modification_time = o.mod_time
       WHERE o.status = 'ok' AND LENGTH(o.text) > 0
       ORDER BY m.creation_time DESC`,
    );
  },

  async search(db: Db, query: string, limit = 300): Promise<OcrHit[]> {
    const terms = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6);
    if (terms.length === 0) {
      return [];
    }
    const clause = terms.map(() => `LOWER(o.text) LIKE ? ESCAPE '\\'`).join(' AND ');
    const params: BindValue[] = terms.map((term) => `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    return db.getAllAsync<OcrHit>(
      `SELECT o.asset_id AS id, o.text AS text FROM ocr o
       JOIN media m ON m.id = o.asset_id
       WHERE ${clause}
       ORDER BY m.creation_time DESC
       LIMIT ${Math.max(1, Math.floor(limit))}`,
      params,
    );
  },
};

// ---------------------------------------------------------------------------------------------
// Protection and rescue

export const protectedRepo = {
  async all(db: Db): Promise<Map<string, number>> {
    const rows = await db.getAllAsync<{ asset_id: string; protected_at: number }>(
      'SELECT asset_id, protected_at FROM protected_assets ORDER BY protected_at DESC',
    );
    return new Map(rows.map((row) => [row.asset_id, row.protected_at]));
  },

  async add(db: Db, ids: readonly string[], now = Date.now()): Promise<void> {
    await writeRows(db, ids, 2, (batch) => ({
      sql: `INSERT OR IGNORE INTO protected_assets (asset_id, protected_at) VALUES ${tuples(batch.length, 2)}`,
      params: batch.flatMap((id) => [id, now]),
    }));
  },

  async remove(db: Db, ids: readonly string[]): Promise<void> {
    for (const part of chunks(ids)) {
      await db.runAsync(
        `DELETE FROM protected_assets WHERE asset_id IN (${placeholders(part.length)})`,
        part,
      );
    }
  },
};

export const rescuedRepo = {
  async all(db: Db): Promise<Set<string>> {
    const rows = await db.getAllAsync<{ asset_id: string }>('SELECT asset_id FROM rescued_assets');
    return new Set(rows.map((row) => row.asset_id));
  },

  async add(db: Db, ids: readonly string[], now = Date.now()): Promise<void> {
    await writeRows(db, ids, 2, (batch) => ({
      sql: `INSERT OR REPLACE INTO rescued_assets (asset_id, rescued_at) VALUES ${tuples(batch.length, 2)}`,
      params: batch.flatMap((id) => [id, now]),
    }));
  },
};

// ---------------------------------------------------------------------------------------------
// Album memberships (Smart Keep Rules)

export const albumItemsRepo = {
  /** asset id -> album ids, for every indexed album. */
  async all(db: Db): Promise<Map<string, string[]>> {
    const rows = await db.getAllAsync<{ album_id: string; asset_id: string }>(
      'SELECT album_id, asset_id FROM album_items',
    );
    const map = new Map<string, string[]>();
    for (const row of rows) {
      const list = map.get(row.asset_id);
      if (list) {
        list.push(row.album_id);
      } else {
        map.set(row.asset_id, [row.album_id]);
      }
    }
    return map;
  },

  /** Replaces the membership of one album in a single transaction. */
  async replaceAlbum(db: Db, albumId: string, assetIds: readonly string[]): Promise<void> {
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM album_items WHERE album_id = ?', [albumId]);
      const perStatement = Math.floor(MAX_PARAMS / 2);
      for (const batch of chunks(assetIds, perStatement)) {
        await db.runAsync(
          `INSERT OR IGNORE INTO album_items (album_id, asset_id) VALUES ${tuples(batch.length, 2)}`,
          batch.flatMap((id) => [albumId, id]),
        );
      }
    });
  },

  async dropAlbumsExcept(db: Db, keepAlbumIds: readonly string[]): Promise<void> {
    if (keepAlbumIds.length === 0) {
      await db.runAsync('DELETE FROM album_items');
      return;
    }
    await db.runAsync(
      `DELETE FROM album_items WHERE album_id NOT IN (${placeholders(keepAlbumIds.length)})`,
      [...keepAlbumIds],
    );
  },
};

// ---------------------------------------------------------------------------------------------
// Collections

export const collectionsRepo = {
  async all(db: Db): Promise<PhotoCollection[]> {
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      cover_asset_id: string | null;
      created_at: number;
      updated_at: number;
      synced_album_id: string | null;
    }>('SELECT * FROM collections ORDER BY updated_at DESC');
    const items = await db.getAllAsync<{ collection_id: string; asset_id: string }>(
      'SELECT collection_id, asset_id FROM collection_items ORDER BY added_at DESC',
    );
    const byCollection = new Map<string, string[]>();
    for (const item of items) {
      const list = byCollection.get(item.collection_id);
      if (list) {
        list.push(item.asset_id);
      } else {
        byCollection.set(item.collection_id, [item.asset_id]);
      }
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      coverAssetId: row.cover_asset_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      syncedAlbumId: row.synced_album_id,
      assetIds: byCollection.get(row.id) ?? [],
    }));
  },

  async create(db: Db, id: string, name: string, now = Date.now()): Promise<void> {
    await db.runAsync(
      'INSERT INTO collections (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [id, name.trim(), now, now],
    );
  },

  async rename(db: Db, id: string, name: string, now = Date.now()): Promise<void> {
    await db.runAsync('UPDATE collections SET name = ?, updated_at = ? WHERE id = ?', [
      name.trim(),
      now,
      id,
    ]);
  },

  async setCover(db: Db, id: string, assetId: string | null, now = Date.now()): Promise<void> {
    await db.runAsync('UPDATE collections SET cover_asset_id = ?, updated_at = ? WHERE id = ?', [
      assetId,
      now,
      id,
    ]);
  },

  async setSyncedAlbum(db: Db, id: string, albumId: string | null): Promise<void> {
    await db.runAsync('UPDATE collections SET synced_album_id = ? WHERE id = ?', [albumId, id]);
  },

  /** Deletes the app-local collection only. Photos in the library are untouched. */
  async remove(db: Db, id: string): Promise<void> {
    await db.runAsync('DELETE FROM collection_items WHERE collection_id = ?', [id]);
    await db.runAsync('DELETE FROM collections WHERE id = ?', [id]);
  },

  async addItems(db: Db, id: string, assetIds: readonly string[], now = Date.now()): Promise<void> {
    await db.withTransactionAsync(async () => {
      const perStatement = Math.floor(MAX_PARAMS / 3);
      for (const batch of chunks(assetIds, perStatement)) {
        await db.runAsync(
          `INSERT OR IGNORE INTO collection_items (collection_id, asset_id, added_at)
           VALUES ${tuples(batch.length, 3)}`,
          batch.flatMap((assetId) => [id, assetId, now]),
        );
      }
      await db.runAsync('UPDATE collections SET updated_at = ? WHERE id = ?', [now, id]);
    });
  },

  async removeItems(db: Db, id: string, assetIds: readonly string[], now = Date.now()): Promise<void> {
    for (const part of chunks(assetIds)) {
      await db.runAsync(
        `DELETE FROM collection_items WHERE collection_id = ? AND asset_id IN (${placeholders(part.length)})`,
        [id, ...part],
      );
    }
    await db.runAsync(
      `UPDATE collections SET updated_at = ?,
         cover_asset_id = CASE WHEN cover_asset_id IN (SELECT asset_id FROM collection_items WHERE collection_id = ?)
           THEN cover_asset_id ELSE NULL END
       WHERE id = ?`,
      [now, id, id],
    );
  },

  /** Drops memberships for assets that no longer exist in the library. */
  async pruneAssets(db: Db, assetIds: readonly string[]): Promise<void> {
    for (const part of chunks(assetIds)) {
      const marks = placeholders(part.length);
      await db.runAsync(`DELETE FROM collection_items WHERE asset_id IN (${marks})`, part);
      await db.runAsync(`UPDATE collections SET cover_asset_id = NULL WHERE cover_asset_id IN (${marks})`, part);
      await db.runAsync(`DELETE FROM protected_assets WHERE asset_id IN (${marks})`, part);
    }
  },
};

// ---------------------------------------------------------------------------------------------
// History

export const historyRepo = {
  async all(db: Db): Promise<CleanupHistoryEntry[]> {
    const rows = await db.getAllAsync<{
      id: string;
      created_at: number;
      started_at: number;
      sources: string;
      reviewed: number;
      kept: number;
      selected: number;
      deleted: number;
      failed: number;
      bytes_removed: number;
      unsized: number;
      status: string;
      deleted_ids: string;
    }>('SELECT * FROM history ORDER BY created_at DESC');
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      startedAt: row.started_at,
      sources: safeJson<string[]>(row.sources, []),
      reviewed: row.reviewed,
      kept: row.kept,
      selected: row.selected,
      deleted: row.deleted,
      failed: row.failed,
      bytesRemoved: row.bytes_removed,
      unsized: row.unsized,
      status: row.status === 'partial' ? 'partial' : row.status === 'failed' ? 'failed' : 'success',
      deletedIds: safeJson<string[]>(row.deleted_ids, []),
    }));
  },

  async add(db: Db, entry: CleanupHistoryEntry): Promise<void> {
    await db.runAsync(
      `INSERT INTO history (id, created_at, started_at, sources, reviewed, kept, selected, deleted,
         failed, bytes_removed, unsized, status, deleted_ids)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.createdAt,
        entry.startedAt,
        JSON.stringify(entry.sources),
        entry.reviewed,
        entry.kept,
        entry.selected,
        entry.deleted,
        entry.failed,
        entry.bytesRemoved,
        entry.unsized,
        entry.status,
        JSON.stringify(entry.deletedIds),
      ],
    );
  },
};

// ---------------------------------------------------------------------------------------------
// Shot Showdown results

export const showdownRepo = {
  async all(db: Db): Promise<Map<string, ShowdownResult>> {
    const rows = await db.getAllAsync<{
      group_id: string;
      keeper_ids: string;
      loser_ids: string;
      decided_at: number;
    }>('SELECT * FROM showdown_results');
    return new Map(
      rows.map((row) => [
        row.group_id,
        {
          groupId: row.group_id,
          keeperIds: safeJson<string[]>(row.keeper_ids, []),
          loserIds: safeJson<string[]>(row.loser_ids, []),
          decidedAt: row.decided_at,
        },
      ]),
    );
  },

  async save(db: Db, result: ShowdownResult): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO showdown_results (group_id, keeper_ids, loser_ids, decided_at)
       VALUES (?, ?, ?, ?)`,
      [result.groupId, JSON.stringify(result.keeperIds), JSON.stringify(result.loserIds), result.decidedAt],
    );
  },

  async remove(db: Db, groupId: string): Promise<void> {
    await db.runAsync('DELETE FROM showdown_results WHERE group_id = ?', [groupId]);
  },
};

// ---------------------------------------------------------------------------------------------
// Custom recipes

type StoredRecipeConfig = Omit<CustomRecipe, 'id' | 'name' | 'createdAt' | 'updatedAt'>;

export const customRecipesRepo = {
  async all(db: Db): Promise<CustomRecipe[]> {
    const rows = await db.getAllAsync<{
      id: string;
      name: string;
      config: string;
      created_at: number;
      updated_at: number;
    }>('SELECT * FROM custom_recipes ORDER BY updated_at DESC');
    const out: CustomRecipe[] = [];
    for (const row of rows) {
      const config = safeJson<StoredRecipeConfig | null>(row.config, null);
      if (!config) {
        continue;
      }
      out.push({
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        mediaTypes: Array.isArray(config.mediaTypes) && config.mediaTypes.length > 0 ? config.mediaTypes : ['photo'],
        albumId: config.albumId ?? null,
        albumTitle: config.albumTitle ?? null,
        range: config.range ?? null,
        sort: config.sort ?? 'newest',
        limit: config.limit ?? null,
        includeReviewed: config.includeReviewed === true,
        respectProtection: config.respectProtection !== false,
      });
    }
    return out;
  },

  async save(db: Db, recipe: CustomRecipe): Promise<void> {
    const { id, name, createdAt, updatedAt, ...config } = recipe;
    await db.runAsync(
      `INSERT INTO custom_recipes (id, name, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, config = excluded.config, updated_at = excluded.updated_at`,
      [id, name.trim(), JSON.stringify(config), createdAt, updatedAt],
    );
  },

  async remove(db: Db, id: string): Promise<void> {
    await db.runAsync('DELETE FROM custom_recipes WHERE id = ?', [id]);
  },
};

// ---------------------------------------------------------------------------------------------
// Goals, settings, dismissed groups

export const goalsRepo = {
  async all(db: Db): Promise<CleanupGoal[]> {
    const rows = await db.getAllAsync<{
      id: string;
      kind: string;
      target: number;
      baseline: number;
      progress: number;
      created_at: number;
      completed_at: number | null;
    }>('SELECT * FROM goals ORDER BY created_at DESC');
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind === 'screenshots' ? 'screenshots' : row.kind === 'session' ? 'session' : 'review',
      target: row.target,
      baseline: row.baseline,
      progress: row.progress,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    }));
  },

  async add(db: Db, goal: CleanupGoal): Promise<void> {
    await db.runAsync(
      `INSERT INTO goals (id, kind, target, baseline, progress, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [goal.id, goal.kind, goal.target, goal.baseline, goal.progress, goal.createdAt, goal.completedAt],
    );
  },

  async update(db: Db, id: string, fields: { progress?: number; completedAt?: number | null }): Promise<void> {
    if (fields.progress !== undefined) {
      await db.runAsync('UPDATE goals SET progress = ? WHERE id = ?', [fields.progress, id]);
    }
    if (fields.completedAt !== undefined) {
      await db.runAsync('UPDATE goals SET completed_at = ? WHERE id = ?', [fields.completedAt, id]);
    }
  },

  async remove(db: Db, id: string): Promise<void> {
    await db.runAsync('DELETE FROM goals WHERE id = ?', [id]);
  },
};

export const kvRepo = {
  async all(db: Db): Promise<Record<string, string>> {
    const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM kv');
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  },

  async get(db: Db, key: string): Promise<string | null> {
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
    return row?.value ?? null;
  },

  async set(db: Db, key: string, value: string): Promise<void> {
    await db.runAsync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, value]);
  },
};

export const dismissedRepo = {
  async all(db: Db): Promise<Set<string>> {
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM dismissed_groups');
    return new Set(rows.map((row) => row.id));
  },

  async add(db: Db, id: string, now = Date.now()): Promise<void> {
    await db.runAsync('INSERT OR REPLACE INTO dismissed_groups (id, dismissed_at) VALUES (?, ?)', [
      id,
      now,
    ]);
  },

  async remove(db: Db, id: string): Promise<void> {
    await db.runAsync('DELETE FROM dismissed_groups WHERE id = ?', [id]);
  },

  async clear(db: Db): Promise<void> {
    await db.runAsync('DELETE FROM dismissed_groups');
  },
};

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
