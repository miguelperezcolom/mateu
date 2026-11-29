/**
 * Files of offline records (phase 5 contract, branch feat/offline-sync-files — coded against it
 * until it lands): a file field (`@FileUpload`, a photo capture) edited OFFLINE keeps the file in the
 * app's documents folder and the record holds a LOCAL reference
 * `mateu-local-file:<id>?name=&type=&size=`. When the change is pushed, the engine's `files` port
 * uploads it against an upload ticket (`X-Mateu-Upload-Ticket` + `X-Mateu-File-Name`, the same
 * endpoint online uploads use) and the record carries the server's `mateu-file:` value; `release`
 * deletes the local copy once the server accepted the change.
 *
 * Pure over a `FileBytes` port (fileBytes.ts: expo-file-system on a device), so it is tested here.
 */
export const LOCAL_FILE_SCHEME = 'mateu-local-file:';

export interface LocalFileRef {
  id: string;
  name: string;
  type: string;
  size: number;
}

/** Where the bytes live (the app's documents folder on a device). */
export interface FileBytes {
  write(id: string, bytes: Uint8Array): Promise<void>;
  read(id: string): Promise<Uint8Array>;
  remove(id: string): Promise<void>;
}

/** The ticket the server gives for one upload (`_offline-upload-ticket`). */
export interface UploadTicket {
  uploadUrl: string;
  ticket: string;
}

export function localFileValue(ref: LocalFileRef): string {
  const q = new URLSearchParams({ name: ref.name, type: ref.type, size: String(ref.size) });
  return `${LOCAL_FILE_SCHEME}${encodeURIComponent(ref.id)}?${q.toString()}`;
}

export function isLocalFile(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(LOCAL_FILE_SCHEME);
}

export function parseLocalFile(value: unknown): LocalFileRef | null {
  if (!isLocalFile(value)) return null;
  const rest = value.slice(LOCAL_FILE_SCHEME.length);
  const [rawId, query = ''] = rest.split('?');
  const q = new URLSearchParams(query);
  const id = decodeURIComponent(rawId ?? '');
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return null; // a name of OUR folder, never a path
  return { id, name: q.get('name') ?? id, type: q.get('type') ?? 'application/octet-stream', size: Number(q.get('size')) || 0 };
}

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
    out = { ...out, [field]: localFileValue({ id, name: `${field}.${extensionOf(data.type)}`, type: data.type, size: data.bytes.length }) };
  }
  return out;
}

/** The engine's `files` port: upload a local reference against a ticket; release it afterwards. */
export function createFilesPort(files: FileBytes, send: (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>) {
  return {
    async upload(localRef: string, ticket: UploadTicket): Promise<string> {
      const ref = parseLocalFile(localRef);
      if (!ref) throw new Error('not a local file reference');
      const bytes = await files.read(ref.id);
      const res = await send(ticket.uploadUrl, {
        method: 'POST',
        headers: { 'X-Mateu-Upload-Ticket': ticket.ticket, 'X-Mateu-File-Name': ref.name, 'Content-Type': ref.type },
        body: bytes,
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}: upload refused`), { status: res.status, response: { status: res.status } });
      const body = (await res.json()) as { value?: string } | string;
      const value = typeof body === 'string' ? body : body?.value;
      if (typeof value !== 'string' || !value.startsWith('mateu-file:')) throw new Error('upload answered no file value');
      return value;
    },
    async release(localRef: string): Promise<void> {
      const ref = parseLocalFile(localRef);
      if (ref) await files.remove(ref.id).catch(() => undefined);
    },
  };
}
