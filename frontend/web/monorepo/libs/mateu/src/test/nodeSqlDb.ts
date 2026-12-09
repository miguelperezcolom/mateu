/**
 * Tests' expo-sqlite: node's own SQLite (`node:sqlite`, a real engine — the store's SQL runs as it
 * does on a device) behind the async `SqlDb` port. In memory unless a file is given.
 */
import { DatabaseSync } from 'node:sqlite';
import type { SqlDb, SqlValue } from '../mateu/ui/infra/offline/sqlDb.ts';

export function nodeSqlDb(file = ':memory:'): SqlDb & { closed: boolean } {
  const db = new DatabaseSync(file);
  const handle = {
    closed: false,
    async execAsync(sql: string) {
      db.exec(sql);
    },
    async runAsync(sql: string, ...params: SqlValue[]) {
      return db.prepare(sql).run(...params);
    },
    async getAllAsync<T>(sql: string, ...params: SqlValue[]) {
      return db.prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(sql: string, ...params: SqlValue[]) {
      return (db.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async closeAsync() {
      handle.closed = true;
      db.close();
    },
  };
  return handle;
}
