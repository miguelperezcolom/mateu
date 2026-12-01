/**
 * Naming what the device keeps per owner (offline-sync.md §5.1): a short, store-key-safe digest
 * (two FNV-1a 32-bit lanes → 16 hex chars) and the async key-value port the session keeps its plain
 * metadata in. Not cryptographic: the digest names keys (an owner is never written in full), it
 * authorises nothing. React Native's outbox (core/outboxOwner.ts) names its keys with this same function.
 */
export function digest(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c ^ (i & 0xff), 0x5bd1e995);
    b ^= b >>> 15;
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** An async key-value store of plain strings (React Native: AsyncStorage / SecureStore; web: localStorage). */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
