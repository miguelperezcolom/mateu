/**
 * The offline databases of the device (offline-sync.md §5.1, §8): ONE per UI and OWNER — the owner
 * of the send queue (core/outboxOwner.ts: issuer + subject + tenant, `anonymous` without sign-in).
 * Another person signing in on the same phone opens another database and never sees the first one's
 * records, and a database is only ever opened FOR its owner: after a sign-out it stays on the device,
 * locked, until the same person signs in again (§12.3).
 *
 * Each database has its own random key (32 bytes), kept in the keychain bound to this device and to
 * the unlock state (`WHEN_UNLOCKED_THIS_DEVICE_ONLY` — the platform port does that), never leaving
 * the device. Removing the UI from the hub deletes its databases and their keys (§8).
 *
 * Pure over ports (platformDb.ts supplies expo-sqlite + SQLCipher; tests node's SQLite), so it is
 * tested as it runs. A platform without SQLite (a binary built before 1.1.0 running newer JS, a
 * failing native module) answers `null`: offline is off and everything else works as before.
 */
import { digest } from './digest.ts';
import type { KeyValueStore } from './digest.ts';
import type { OfflineStore } from './engine.ts';

/** A store that can be closed, and told which fields of a dataset to index. */
export interface OpenOfflineStore extends OfflineStore {
  close(): Promise<void>;
  setIndexFields?(dataset: string, fields: string[]): Promise<void>;
}

export interface DatabasePorts {
  /** keychain for the database keys (WHEN_UNLOCKED_THIS_DEVICE_ONLY on devices) */
  keys: KeyValueStore;
  /** plain metadata: which databases a UI has (names only) */
  meta: KeyValueStore;
  /** opens (creating when missing) the database `name` with `keyHex`; null when the platform has none */
  openStore(name: string, keyHex: string): Promise<OpenOfflineStore | null>;
  /** deletes the database file `name` (missing = fine) */
  deleteStore(name: string): Promise<void>;
  random(bytes: Uint8Array): Uint8Array;
}

const safe = (s: string): string => s.replace(/[^A-Za-z0-9._-]/g, '_');

/** The database file of a UI and owner (the owner by its digest: the full owner is never written). */
export function databaseNameOf(uiId: string, owner: string): string {
  return `mateu-offline-${safe(uiId)}-${digest(owner)}.db`;
}

const keyKeyOf = (name: string): string => `mateu.offline.key.${safe(name)}`;
const indexKeyOf = (uiId: string): string => `mateu.offline.${safe(uiId)}.databases`;

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function listOf(meta: KeyValueStore, uiId: string): Promise<string[]> {
  try {
    const raw = await meta.get(indexKeyOf(uiId));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [];
  } catch {
    return [];
  }
}

export class OfflineDatabases {
  private readonly ports: DatabasePorts;
  private readonly open = new Map<string, Promise<OpenOfflineStore | null>>();

  constructor(ports: DatabasePorts) {
    this.ports = ports;
  }

  /**
   * The database of `uiId` for `owner` (opened once, shared while open). `owner` null = nobody to
   * open it for (a sign-in whose identity is unknown, or signed out): nothing is opened.
   */
  storeFor(uiId: string, owner: string | null | undefined): Promise<OpenOfflineStore | null> {
    if (!owner) return Promise.resolve(null);
    const name = databaseNameOf(uiId, owner);
    let opening = this.open.get(name);
    if (!opening) {
      opening = this.openNamed(uiId, name).catch((e) => {
        console.warn('[Mateu] offline: the database could not be opened — offline is off for this UI', e instanceof Error ? e.name : '');
        return null;
      });
      this.open.set(name, opening);
      void opening.then((s) => {
        if (!s) this.open.delete(name);
      });
    }
    return opening;
  }

  /** Whether `uiId` has a database for `owner` on this device (it is not made to find out). */
  async has(uiId: string, owner: string): Promise<boolean> {
    return (await listOf(this.ports.meta, uiId)).includes(databaseNameOf(uiId, owner));
  }

  private async openNamed(uiId: string, name: string): Promise<OpenOfflineStore | null> {
    const { keys, meta } = this.ports;
    let key = await keys.get(keyKeyOf(name));
    if (!key) {
      key = hex(this.ports.random(new Uint8Array(32)));
      await keys.set(keyKeyOf(name), key);
    }
    const store = await this.ports.openStore(name, key);
    if (!store) return null;
    const list = await listOf(meta, uiId);
    if (!list.includes(name)) await meta.set(indexKeyOf(uiId), JSON.stringify([...list, name]));
    return store;
  }

  /** Closes the database of `uiId` for `owner` (sign-out: it stays on the device, locked). */
  async close(uiId: string, owner: string): Promise<void> {
    const name = databaseNameOf(uiId, owner);
    const opening = this.open.get(name);
    this.open.delete(name);
    const store = opening ? await opening : null;
    await store?.close().catch(() => undefined);
  }

  /** Removing the UI: every database it has (any owner) and their keys go. */
  async removeUi(uiId: string): Promise<void> {
    for (const name of await listOf(this.ports.meta, uiId)) {
      const opening = this.open.get(name);
      this.open.delete(name);
      const store = opening ? await opening.catch(() => null) : null;
      await store?.close().catch(() => undefined);
      await this.ports.deleteStore(name).catch(() => undefined);
      await this.ports.keys.remove(keyKeyOf(name)).catch(() => undefined);
    }
    await this.ports.meta.remove(indexKeyOf(uiId)).catch(() => undefined);
  }
}
