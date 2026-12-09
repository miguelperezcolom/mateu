/**
 * Web build: no SQLCipher — the offline copy goes to localStorage, unencrypted, one entry per UI and
 * owner (persistedMemoryStore.ts says why and what that means). Same `OfflineDatabases` rules as a
 * device: per owner, locked after a sign-out, deleted with the UI.
 */
import { metaStore } from '../hub/storage.ts';
import { secureRandomBytes } from '../core/secureRandom.ts';
import { OfflineDatabases } from './databases.ts';
import { persistedMemoryStore } from './persistedMemoryStore.ts';

const local = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export const offlineDatabases = new OfflineDatabases({
  // no keychain on the web: the key names the copy, nothing is encrypted with it
  keys: {
    get: async (k) => local()?.getItem(k) ?? null,
    set: async (k, v) => local()?.setItem(k, v),
    remove: async (k) => local()?.removeItem(k),
  },
  meta: metaStore,
  openStore: async (name) => persistedMemoryStore(() => local()?.getItem(name) ?? null, (v) => local()?.setItem(name, v)),
  deleteStore: async (name) => local()?.removeItem(name),
  random: secureRandomBytes,
});

/** The browser cannot tell Wi-Fi from cellular reliably: the web build treats every network as unmetered. */
export async function isUnmetered(): Promise<boolean> {
  return true;
}
