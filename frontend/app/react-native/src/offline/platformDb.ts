/**
 * Devices: the offline databases on expo-sqlite built with SQLCipher (app.json plugin
 * `["expo-sqlite", {"useSQLCipher": true}]`), each opened with its own random key, which lives in
 * the keychain / keystore with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (never backed up, never on another
 * device, unreadable while the phone is locked).
 *
 * expo-sqlite is required lazily and inside a try: a binary without the native module (one built
 * before app 1.1.0) answers null, so offline is simply off and the rest of the app is unchanged.
 * The web build uses platformDb.web.ts instead (Metro picks it by platform).
 */
import * as SecureStore from 'expo-secure-store';
import { secureRandomBytes } from '../core/secureRandom.ts';
import { metaStore } from '../hub/storage.ts';
import { OfflineDatabases, type OpenOfflineStore } from './databases.ts';
import { SqliteOfflineStore } from './sqliteOfflineStore.ts';
import type { SqlDb } from './sqlDb.ts';

type SQLiteModule = {
  openDatabaseAsync(name: string): Promise<SqlDb>;
  deleteDatabaseAsync(name: string): Promise<void>;
};

let sqlite: SQLiteModule | null | undefined;
function sqliteModule(): SQLiteModule | null {
  if (sqlite !== undefined) return sqlite;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sqlite = require('expo-sqlite') as SQLiteModule;
  } catch {
    console.warn('[Mateu] offline: this app build has no SQLite — offline is off');
    sqlite = null;
  }
  return sqlite;
}

const deviceKeys = {
  get: (k: string) => SecureStore.getItemAsync(k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: (k: string) => SecureStore.deleteItemAsync(k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};

async function openStore(name: string, keyHex: string): Promise<OpenOfflineStore | null> {
  const module = sqliteModule();
  if (!module) return null;
  const db = await module.openDatabaseAsync(name);
  // SQLCipher: a raw 256-bit key (no passphrase derivation), before anything else touches the file
  await db.execAsync(`PRAGMA key = "x'${keyHex.replace(/[^0-9a-f]/gi, '')}'"`);
  await db.execAsync('PRAGMA journal_mode = WAL');
  return SqliteOfflineStore.open(db);
}

export const offlineDatabases = new OfflineDatabases({
  keys: deviceKeys,
  meta: metaStore,
  openStore,
  deleteStore: async (name) => {
    await sqliteModule()?.deleteDatabaseAsync(name);
  },
  random: secureRandomBytes,
});

/** Whether the network now is unmetered (Wi-Fi / ethernet): `wifiOnly` datasets wait for it. */
export async function isUnmetered(): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as { getNetworkStateAsync(): Promise<{ type?: string }>; NetworkStateType: Record<string, string> };
    const state = await Network.getNetworkStateAsync();
    return state.type === Network.NetworkStateType.WIFI || state.type === Network.NetworkStateType.ETHERNET;
  } catch {
    return false; // unknown = metered: a big catalogue is not downloaded on cellular
  }
}
