import type { Db } from './types';

export interface Migration {
  version: number;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE media (
        id TEXT PRIMARY KEY NOT NULL,
        uri TEXT NOT NULL DEFAULT '',
        media_type TEXT NOT NULL,
        width INTEGER NOT NULL DEFAULT 0,
        height INTEGER NOT NULL DEFAULT 0,
        duration REAL NOT NULL DEFAULT 0,
        creation_time INTEGER NOT NULL DEFAULT 0,
        modification_time INTEGER NOT NULL DEFAULT 0,
        filename TEXT NOT NULL DEFAULT '',
        subtypes TEXT NOT NULL DEFAULT '',
        is_favorite INTEGER NOT NULL DEFAULT 0,
        is_screenshot INTEGER NOT NULL DEFAULT 0,
        is_screen_recording INTEGER NOT NULL DEFAULT 0,
        file_size INTEGER,
        paired_size INTEGER,
        size_mod_time INTEGER,
        scan_id INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX media_creation ON media(creation_time)`,
      `CREATE TABLE analysis (
        asset_id TEXT PRIMARY KEY NOT NULL,
        mod_time INTEGER NOT NULL,
        version INTEGER NOT NULL,
        status TEXT NOT NULL,
        dhash TEXT,
        sharpness REAL,
        sharpness_max REAL,
        mean_luma REAL,
        dark_clip REAL,
        bright_clip REAL,
        has_print INTEGER NOT NULL DEFAULT 0,
        print_revision INTEGER,
        content_hash TEXT,
        hash_status TEXT,
        analyzed_at INTEGER NOT NULL
      )`,
      `CREATE TABLE pair_distance (
        pair TEXT PRIMARY KEY NOT NULL,
        distance REAL
      )`,
      `CREATE TABLE ocr (
        asset_id TEXT PRIMARY KEY NOT NULL,
        mod_time INTEGER NOT NULL,
        status TEXT NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        indexed_at INTEGER NOT NULL
      )`,
      `CREATE TABLE protected_assets (
        asset_id TEXT PRIMARY KEY NOT NULL,
        protected_at INTEGER NOT NULL
      )`,
      `CREATE TABLE rescued_assets (
        asset_id TEXT PRIMARY KEY NOT NULL,
        rescued_at INTEGER NOT NULL
      )`,
      `CREATE TABLE collections (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        cover_asset_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        synced_album_id TEXT
      )`,
      `CREATE TABLE collection_items (
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (collection_id, asset_id)
      )`,
      `CREATE TABLE history (
        id TEXT PRIMARY KEY NOT NULL,
        created_at INTEGER NOT NULL,
        started_at INTEGER NOT NULL,
        sources TEXT NOT NULL,
        reviewed INTEGER NOT NULL,
        kept INTEGER NOT NULL,
        selected INTEGER NOT NULL,
        deleted INTEGER NOT NULL,
        failed INTEGER NOT NULL,
        bytes_removed INTEGER NOT NULL,
        unsized INTEGER NOT NULL,
        status TEXT NOT NULL,
        deleted_ids TEXT NOT NULL
      )`,
      `CREATE TABLE goals (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        target INTEGER NOT NULL,
        baseline INTEGER NOT NULL,
        progress INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        completed_at INTEGER
      )`,
      `CREATE TABLE kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE dismissed_groups (
        id TEXT PRIMARY KEY NOT NULL,
        dismissed_at INTEGER NOT NULL
      )`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE INDEX collection_items_asset ON collection_items(asset_id)`,
      `CREATE INDEX media_type_size ON media(media_type, file_size)`,
      `CREATE INDEX history_created ON history(created_at)`,
    ],
  },
  {
    // Cleanup Inbox, Shot Showdown, Smart Keep Rules, custom recipes and document detection.
    version: 3,
    statements: [
      // When Flick first saw the asset. Set on insert only, so imports with old capture dates
      // still count as "new since your last cleanup". Rows from before this migration keep 0.
      `ALTER TABLE media ADD COLUMN first_seen_at INTEGER NOT NULL DEFAULT 0`,
      `CREATE INDEX media_first_seen ON media(first_seen_at)`,
      `CREATE INDEX media_modification ON media(modification_time)`,
      // Vision document-segmentation confidence (0-1), NULL when not measured.
      `ALTER TABLE analysis ADD COLUMN doc_conf REAL`,
      `CREATE INDEX pair_distance_value ON pair_distance(distance)`,
      `CREATE TABLE showdown_results (
        group_id TEXT PRIMARY KEY NOT NULL,
        keeper_ids TEXT NOT NULL,
        loser_ids TEXT NOT NULL,
        decided_at INTEGER NOT NULL
      )`,
      `CREATE TABLE custom_recipes (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        config TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      // Memberships of the albums a Smart Keep Rule protects. Only those albums are indexed.
      `CREATE TABLE album_items (
        album_id TEXT NOT NULL,
        asset_id TEXT NOT NULL,
        PRIMARY KEY (album_id, asset_id)
      )`,
      `CREATE INDEX album_items_asset ON album_items(asset_id)`,
    ],
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Applies each pending migration in its own transaction, then bumps `user_version`. */
export async function migrate(db: Db, migrations: Migration[] = MIGRATIONS): Promise<number> {
  await db.execAsync('PRAGMA foreign_keys = ON');
  let current = await getSchemaVersion(db);

  for (const migration of migrations) {
    if (migration.version <= current) {
      continue;
    }
    await db.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
    });
    await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    current = migration.version;
  }

  return current;
}
