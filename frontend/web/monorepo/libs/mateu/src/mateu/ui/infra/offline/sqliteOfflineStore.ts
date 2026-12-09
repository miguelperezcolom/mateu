/**
 * The offline engine's storage port (protocol.md §4 `OfflineStore`) on SQLite — on a device the
 * SQLCipher-encrypted database of ONE UI and ONE owner (offlineDb.ts opens it). Schema, protocol §5:
 *
 *   records(dataset, key, json, base_json, version, local_status, deleted, server_changed, server_json)
 *   idx(dataset, key, field, value)   — the pack's `indexFields`, so `equals` does not scan JSON
 *   log(seq, json)                    — the change log, in order
 *   meta(k, v)                        — cursors (`cursor.<dataset>`), lastSyncedAt, packs, …
 *
 * A value is kept as JSON text (version and index values too), so what comes back is exactly what
 * went in, whatever its type. An optional `StoreCodec` seals every value column (records, bases, the
 * server's copy, the log, meta) on its way in and opens it on its way out — the web's at-rest
 * encryption (offline-sync.md §10.1; a device has SQLCipher instead and passes none). Index values
 * then go through its deterministic `indexKey`, so `equals` still finds them without storing them. `transaction` is BEGIN/COMMIT/ROLLBACK on the one connection; a call
 * made while one is open runs inside it (React Native has no async context to tell a nested call
 * from a concurrent one — the in-memory reference store behaves the same), so the outer one decides.
 * A single statement outside a transaction is atomic on its own. Logs never carry values (ids and counts only).
 */
import type { OfflineStore, StoreQuery, StoredRecord, LogEntry, LocalStatus, Row } from './engine.ts';
import type { SqlDb, SqlValue } from './sqlDb.ts';

export const SCHEMA_VERSION = 1;

/** Seals the stored text (the web: AES-GCM per value, HMAC for index values — webCrypto.ts). */
export interface StoreCodec {
  seal(text: string): Promise<string>;
  open(text: string): Promise<string>;
  /** a deterministic stand-in for an index value (equality is all the index answers) */
  indexKey(text: string): Promise<string>;
}

const PLAIN: StoreCodec = {
  seal: async (t) => t,
  open: async (t) => t,
  indexKey: async (t) => t,
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (
  dataset TEXT NOT NULL, key TEXT NOT NULL, json TEXT NOT NULL, base_json TEXT, version TEXT,
  local_status TEXT NOT NULL DEFAULT 'clean', deleted INTEGER NOT NULL DEFAULT 0,
  server_changed INTEGER NOT NULL DEFAULT 0, server_json TEXT,
  PRIMARY KEY (dataset, key));
CREATE TABLE IF NOT EXISTS idx (dataset TEXT NOT NULL, key TEXT NOT NULL, field TEXT NOT NULL, value TEXT);
CREATE INDEX IF NOT EXISTS idx_lookup ON idx (dataset, field, value);
CREATE INDEX IF NOT EXISTS idx_record ON idx (dataset, key);
CREATE TABLE IF NOT EXISTS log (seq INTEGER PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
`;

interface RecordRow {
  dataset: string;
  key: string;
  json: string;
  base_json: string | null;
  version: string | null;
  local_status: string;
  deleted: number;
  server_changed: number;
  server_json: string | null;
}

const enc = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(v));

const indexFieldsKey = (dataset: string) => `indexFields.${dataset}`;
const cursorKey = (dataset: string) => `cursor.${dataset}`;

async function toStored(r: RecordRow, codec: StoreCodec): Promise<StoredRecord> {
  const json = async (v: string | null): Promise<Row | null> => (v === null ? null : (JSON.parse(await codec.open(v)) as Row));
  const out: StoredRecord = {
    dataset: r.dataset,
    key: r.key,
    record: (await json(r.json)) as Row,
    base: await json(r.base_json),
    localStatus: r.local_status as LocalStatus,
  };
  if (r.version !== null) out.version = JSON.parse(r.version);
  if (r.deleted) out.deleted = true;
  if (r.server_changed) out.serverChanged = true;
  if (r.server_json !== null) out.serverRecord = (await json(r.server_json)) as Row;
  return out;
}

export class SqliteOfflineStore implements OfflineStore {
  private readonly db: SqlDb;
  private readonly codec: StoreCodec;
  private depth = 0;
  private indexFields = new Map<string, string[]>();

  private constructor(db: SqlDb, codec: StoreCodec) {
    this.db = db;
    this.codec = codec;
  }

  /** Creates the tables when missing and reads what the store needs to have at hand. */
  static async open(db: SqlDb, codec: StoreCodec = PLAIN): Promise<SqliteOfflineStore> {
    await db.execAsync(SCHEMA);
    const store = new SqliteOfflineStore(db, codec);
    const rows = await db.getAllAsync<{ k: string; v: string }>("SELECT k, v FROM meta WHERE k LIKE 'indexFields.%'");
    for (const r of rows) store.indexFields.set(r.k.slice('indexFields.'.length), JSON.parse(await codec.open(r.v)) as string[]);
    const version = await store.getMeta('schemaVersion');
    if (version === undefined) await store.setMeta('schemaVersion', SCHEMA_VERSION);
    return store;
  }

  async close(): Promise<void> {
    await this.db.closeAsync?.();
  }

  /**
   * The fields of a dataset kept in the index table (the pack's `indexFields`). Changing them
   * rebuilds that dataset's index.
   */
  async setIndexFields(dataset: string, fields: string[]): Promise<void> {
    const next = [...new Set(fields)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); // code-unit order: stable across locales
    const current = this.indexFields.get(dataset) ?? [];
    if (next.join('\u0000') === current.join('\u0000')) return;
    await this.transaction(async () => {
      this.indexFields.set(dataset, next);
      await this.setMeta(indexFieldsKey(dataset), next);
      await this.db.runAsync('DELETE FROM idx WHERE dataset = ?', dataset);
      for (const r of await this.getRecords(dataset, { includeDeleted: true })) await this.writeIndex(r);
    });
  }

  async getRecord(dataset: string, key: string): Promise<StoredRecord | null> {
    const row = await this.db.getFirstAsync<RecordRow>('SELECT * FROM records WHERE dataset = ? AND key = ?', dataset, key);
    return row ? toStored(row, this.codec) : null;
  }

  async getRecords(dataset: string, query: StoreQuery = {}): Promise<StoredRecord[]> {
    const indexed = this.indexFields.get(dataset) ?? [];
    const equals = Object.entries(query.equals ?? {});
    let sql = 'SELECT r.* FROM records r WHERE r.dataset = ?';
    const params: SqlValue[] = [dataset];
    if (!query.includeDeleted) sql += ' AND r.deleted = 0';
    const rest: [string, unknown][] = [];
    for (const [field, value] of equals) {
      if (indexed.includes(field)) {
        sql += ' AND EXISTS (SELECT 1 FROM idx i WHERE i.dataset = r.dataset AND i.key = r.key AND i.field = ? AND i.value IS ?)';
        params.push(field, await this.indexValue(value));
      } else rest.push([field, value]);
    }
    sql += ' ORDER BY r.rowid';
    const rows = await this.db.getAllAsync<RecordRow>(sql, ...params);
    const out = await Promise.all(rows.map((r) => toStored(r, this.codec)));
    return rest.length === 0 ? out : out.filter((r) => rest.every(([f, v]) => r.record[f] === v));
  }

  private async sealed(v: unknown): Promise<string | null> {
    return v === null || v === undefined ? null : this.codec.seal(JSON.stringify(v));
  }

  private async indexValue(v: unknown): Promise<string> {
    return this.codec.indexKey(JSON.stringify(v ?? null));
  }

  async putRecord(record: StoredRecord): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO records (dataset, key, json, base_json, version, local_status, deleted, server_changed, server_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (dataset, key) DO UPDATE SET json = excluded.json, base_json = excluded.base_json,
         version = excluded.version, local_status = excluded.local_status, deleted = excluded.deleted,
         server_changed = excluded.server_changed, server_json = excluded.server_json`,
      record.dataset, record.key, (await this.sealed(record.record ?? {}))!, await this.sealed(record.base),
      enc(record.version), record.localStatus ?? 'clean', record.deleted ? 1 : 0, record.serverChanged ? 1 : 0,
      await this.sealed(record.serverRecord),
    );
    await this.writeIndex(record);
  }

  private async writeIndex(record: StoredRecord): Promise<void> {
    const fields = this.indexFields.get(record.dataset);
    if (!fields || fields.length === 0) return;
    await this.db.runAsync('DELETE FROM idx WHERE dataset = ? AND key = ?', record.dataset, record.key);
    for (const f of fields) {
      await this.db.runAsync('INSERT INTO idx (dataset, key, field, value) VALUES (?, ?, ?, ?)', record.dataset, record.key, f, await this.indexValue(record.record?.[f]));
    }
  }

  async deleteRecord(dataset: string, key: string): Promise<void> {
    await this.db.runAsync('DELETE FROM records WHERE dataset = ? AND key = ?', dataset, key);
    await this.db.runAsync('DELETE FROM idx WHERE dataset = ? AND key = ?', dataset, key);
  }

  async clearDataset(dataset: string): Promise<void> {
    await this.db.runAsync('DELETE FROM records WHERE dataset = ?', dataset);
    await this.db.runAsync('DELETE FROM idx WHERE dataset = ?', dataset);
  }

  async getCursor(dataset: string): Promise<string | null> {
    return ((await this.getMeta(cursorKey(dataset))) as string | null | undefined) ?? null;
  }

  async setCursor(dataset: string, cursor: string | null): Promise<void> {
    await this.setMeta(cursorKey(dataset), cursor);
  }

  async readLog(): Promise<LogEntry[]> {
    const rows = await this.db.getAllAsync<{ json: string }>('SELECT json FROM log ORDER BY seq');
    return Promise.all(rows.map(async (r) => JSON.parse(await this.codec.open(r.json)) as LogEntry));
  }

  async writeLog(entries: LogEntry[]): Promise<void> {
    await this.transaction(async () => {
      await this.db.runAsync('DELETE FROM log');
      for (const e of entries) await this.db.runAsync('INSERT INTO log (seq, json) VALUES (?, ?)', e.seq, await this.codec.seal(JSON.stringify(e)));
    });
  }

  async getMeta(key: string): Promise<unknown> {
    const row = await this.db.getFirstAsync<{ v: string | null }>('SELECT v FROM meta WHERE k = ?', key);
    return row && row.v !== null ? JSON.parse(await this.codec.open(row.v)) : undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    if (value === undefined) await this.db.runAsync('DELETE FROM meta WHERE k = ?', key);
    else await this.db.runAsync('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', key, await this.codec.seal(JSON.stringify(value)));
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.depth > 0) return work(); // nested: the outer one decides
    this.depth++;
    const indexBefore = new Map(this.indexFields);
    try {
      await this.db.execAsync('BEGIN IMMEDIATE');
    } catch (e) {
      this.depth--;
      throw e;
    }
    try {
      const out = await work();
      await this.db.execAsync('COMMIT');
      return out;
    } catch (e) {
      await this.db.execAsync('ROLLBACK').catch(() => undefined);
      this.indexFields = indexBefore;
      throw e;
    } finally {
      this.depth--;
    }
  }
}
