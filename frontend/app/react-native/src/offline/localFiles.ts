/**
 * Files of offline records (protocol.md §6) on React Native. A file field (`@FileUpload`, a photo
 * capture) written OFFLINE keeps its bytes in the app's documents folder and the record holds the
 * engine's local reference (`localFileRef` → `mateu-local-file:<id>?name=&type=&size=`). At sync
 * the engine asks a ticket and calls this `OfflineFiles` port: the bytes go up exactly like an
 * online upload (core/fileUploader.ts — through Mateu with `X-Mateu-Upload-Ticket` +
 * `X-Mateu-File-Name`, or to the store's pre-signed target first when the ticket says `direct`),
 * the record then carries the server's `mateu-file:` value, and `release` deletes the local copy.
 *
 * Pure over a `FileBytes` port (fileBytes.ts: expo-file-system on a device), so it is tested here.
 */
import { localFileRef, parseLocalFileRef, type OfflineFiles, type UploadTicket } from '../shared/offlineEngine.ts';
import { uploadFile, UploadError, type UploadApi, type UploadTransport } from '../core/fileUploader.ts';

/** Where the bytes live (the app's documents folder on a device). */
export interface FileBytes {
  write(id: string, bytes: Uint8Array): Promise<void>;
  read(id: string): Promise<Uint8Array>;
  remove(id: string): Promise<void>;
}

/** An id of OUR folder, never a path. */
const safeId = (id: string | undefined): string | null => (id && /^[A-Za-z0-9._-]+$/.test(id) ? id : null);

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

/**
 * The engine's `files` port. An upload refusal is thrown with its status (`response.status`: 413 /
 * 415 become the engine's field errors) and the server's words (`fileRefusal`); a transport failure
 * is thrown as it came (the engine waits and tries again).
 */
export function createFilesPort(files: FileBytes, api: UploadApi, transport: UploadTransport): OfflineFiles {
  return {
    async upload(localRef: string, ticket: UploadTicket): Promise<string> {
      const ref = parseLocalFileRef(localRef);
      const id = safeId(ref?.id);
      if (!ref || !id) throw Object.assign(new Error('not a local file reference'), { fileRefusal: 'The file could not be uploaded.' });
      const bytes = await files.read(id);
      try {
        return await uploadFile(
          api,
          { uploadUrl: ticket.uploadUrl, uploadTicket: ticket.ticket, uploadDirect: !!ticket.direct, multiple: false },
          { name: ref.name ?? id, contentType: ref.type, size: ref.size ?? bytes.length, body: bytes },
          transport,
        );
      } catch (e) {
        if (e instanceof UploadError && e.status > 0) throw Object.assign(e, { response: { status: e.status }, fileRefusal: e.message });
        // never reached the server: a network failure (waits for the connection), not a refusal
        if (e instanceof UploadError) throw new TypeError('Network request failed');
        throw e;
      }
    },
    async release(localRef: string): Promise<void> {
      const id = safeId(parseLocalFileRef(localRef)?.id);
      if (id) await files.remove(id).catch(() => undefined);
    },
  };
}
