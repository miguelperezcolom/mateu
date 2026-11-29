/**
 * The part of expo-sqlite's `SQLiteDatabase` the offline store uses — a port, so the store runs on
 * expo-sqlite on a device and on node's own SQLite in tests (sqlDb.testkit.ts) with no change.
 */
export type SqlValue = string | number | null;

export interface SqlDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: SqlValue[]): Promise<unknown>;
  getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  closeAsync?(): Promise<void>;
}
