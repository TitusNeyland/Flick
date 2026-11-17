import * as SQLite from 'expo-sqlite';

import { migrate } from './migrations';
import type { BindValue, Db } from './types';

export const DATABASE_NAME = 'flick.db';

function wrap(db: SQLite.SQLiteDatabase): Db {
  // SQLite rejects nested BEGINs, and the scanner and UI can both start transactions.
  let transactionTail: Promise<void> = Promise.resolve();
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const result = await db.runAsync(sql, params as BindValue[]);
      return { changes: result.changes };
    },
    getAllAsync: <T>(sql: string, params: BindValue[] = []) => db.getAllAsync<T>(sql, params),
    getFirstAsync: <T>(sql: string, params: BindValue[] = []) => db.getFirstAsync<T>(sql, params),
    withTransactionAsync: (task) => {
      const run = transactionTail.then(() => db.withTransactionAsync(task));
      transactionTail = run.catch(() => undefined);
      return run;
    },
  };
}

let opening: Promise<Db> | null = null;

export function openDatabase(): Promise<Db> {
  if (!opening) {
    opening = (async () => {
      const raw = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await raw.execAsync('PRAGMA journal_mode = WAL');
      const db = wrap(raw);
      await migrate(db);
      return db;
    })().catch((error: unknown) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}
