/**
 * Files of offline records (protocol.md §6), the platform-neutral half: a file field written OFFLINE
 * (a data URI — the file chosen or the photo taken just now) keeps its bytes in the platform's own
 * place (`FileBytes`: React Native's documents folder, the web's IndexedDB) and the record holds the
 * engine's local reference (`localFileRef` → `mateu-local-file:<id>?name=&type=&size=`). Each platform
 * supplies the engine's `OfflineFiles` upload port over its own uploader.
 */
import { localFileRef } from './engine.ts';

/** Where the bytes live (the app's documents folder on a device). */
export interface FileBytes {
  write(id: string, bytes: Uint8Array): Promise<void>;
  read(id: string): Promise<Uint8Array>;
  remove(id: string): Promise<void>;
}

/** An id of OUR folder, never a path. */
export const safeFileId = (id: string | undefined): string | null => (id && /^[A-Za-z0-9._-]+$/.test(id) ? id : null);

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64Bytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let n = 0;
  for (const ch of clean) {
    buffer = (buffer << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (buffer >> bits) & 0xff;
    }
  }
  return out.slice(0, n);
}

/** A data URI's type and bytes (what the file / photo fields put in a value), or null. */
export function dataUriBytes(value: unknown): { type: string; bytes: Uint8Array } | null {
  if (typeof value !== 'string') return null;
  const m = /^data:([^;,]*)(;[^,]*)?,(.*)$/s.exec(value);
  if (!m) return null;
  const type = m[1] || 'application/octet-stream';
  const bytes = /;base64/i.test(m[2] ?? '') ? base64Bytes(m[3]) : new TextEncoder().encode(decodeURIComponent(m[3]));
  return { type, bytes };
}

const extensionOf = (type: string): string => {
  const sub = type.split('/')[1]?.split(/[+;]/)[0] ?? 'bin';
  return sub === 'jpeg' ? 'jpg' : sub.replace(/[^a-z0-9]/gi, '') || 'bin';
};

/**
 * A record about to be written offline: each of `fileFields` holding a data URI (the file chosen
 * or the photo taken just now) is kept as a file and replaced by its local reference.
 */
export async function keepFilesLocally(record: Record<string, unknown>, fileFields: string[], files: FileBytes, newId: () => string): Promise<Record<string, unknown>> {
  let out = record;
  for (const field of fileFields) {
    const data = dataUriBytes(record[field]);
    if (!data) continue;
    const id = newId().replace(/[^A-Za-z0-9._-]/g, '');
    await files.write(id, data.bytes);
    out = { ...out, [field]: localFileRef({ id, name: `${field}.${extensionOf(data.type)}`, type: data.type, size: data.bytes.length }) };
  }
  return out;
}
