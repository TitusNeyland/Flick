import initSqlJs, { type BindParams, type Database } from 'sql.js';

import type { BindValue, Db } from '@/db/types';

/** Runs the app's real SQL against an in-memory SQLite (sql.js) through the same `Db` interface. */
export async function createTestDb(): Promise<{ db: Db; raw: Database }> {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();

  const all = <T>(sql: string, params: BindValue[] = []): T[] => {
    const statement = raw.prepare(sql);
    try {
      statement.bind(params as BindParams);
      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }
      return rows;
    } finally {
      statement.free();
    }
  };

  const db: Db = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params = []) {
      raw.run(sql, params as BindParams);
      return { changes: raw.getRowsModified() };
    },
    async getAllAsync<T>(sql: string, params?: BindValue[]) {
      return all<T>(sql, params);
    },
    async getFirstAsync<T>(sql: string, params?: BindValue[]) {
      return all<T>(sql, params)[0] ?? null;
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };

  return { db, raw };
}
