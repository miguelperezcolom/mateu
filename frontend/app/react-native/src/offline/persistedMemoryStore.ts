/**
 * The offline store of the WEB build (Expo web — development and demos): the engine's own
 * `InMemoryOfflineStore`, written whole to one string after every change that is not inside a
 * transaction (and once a transaction commits), and read back from it on open. The web has no
 * SQLCipher (expo-sqlite's wasm build needs cross-origin isolation the dev server does not give), so
 * the copy sits UNENCRYPTED in the browser's storage, per UI and owner like on a device — the web
 * renderers keep their tokens there too. Not for production data on a shared computer.
 */
import { InMemoryOfflineStore, type LogEntry, type StoredRecord } from '../shared/offlineEngine.ts';
import type { OpenOfflineStore } from './databases.ts';

interface Snapshot {
  records?: [string, StoredRecord][];
  cursors?: [string, string | null][];
  log?: LogEntry[];
  meta?: [string, unknown][];
}

/** What the in-memory store keeps (TypeScript-private, plain properties at runtime). */
type Internals = { records: Map<string, StoredRecord>; cursors: Map<string, string | null>; log: LogEntry[]; meta: Map<string, unknown>; depth: number };

const MUTATIONS = ['putRecord', 'deleteRecord', 'clearDataset', 'setCursor', 'writeLog', 'setMeta', 'transaction'] as const;

export function persistedMemoryStore(read: () => string | null, write: (value: string) => void): OpenOfflineStore {
  const store = new InMemoryOfflineStore();
  const inner = store as unknown as Internals;
  try {
    const raw = read();
    if (raw) {
      const s = JSON.parse(raw) as Snapshot;
      inner.records = new Map(s.records ?? []);
      inner.cursors = new Map(s.cursors ?? []);
      inner.log = s.log ?? [];
      inner.meta = new Map(s.meta ?? []);
    }
  } catch {
    // an unreadable copy is left in place (never overwritten by an empty one until something changes)
  }
  const save = () => {
    if (inner.depth > 0) return;
    try {
      write(JSON.stringify({ records: [...inner.records], cursors: [...inner.cursors], log: inner.log, meta: [...inner.meta] } satisfies Snapshot));
    } catch {
      // storage full / blocked: this launch keeps working from memory
    }
  };
  const target = store as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  for (const name of MUTATIONS) {
    const original = target[name].bind(store);
    target[name] = async (...args: unknown[]) => {
      const out = await original(...args);
      save();
      return out;
    };
  }
  return Object.assign(store, { close: async () => undefined }) as unknown as OpenOfflineStore;
}
