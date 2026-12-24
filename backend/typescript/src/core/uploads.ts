// File uploads through the application's FileStorage (EXPERIMENTAL) — the TypeScript twin of
// Java's upload tickets + /mateu/v3/upload and Python's mateu_ui.core.uploads (contract:
// design/uploads/file-uploads-contract.md).
//
// A `@fileUpload()` field the caller may edit, with a matching store registered, carries three
// attributes the server adds: `uploadUrl`, `uploadTicket` (a signed, caller-bound, 8 h ticket
// naming the store, the field, the size limit, the accepted types and `multiple`) and, for a store
// issuing pre-signed targets, `uploadDirect`. The endpoints accept only what a ticket allows.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { decodeComponent, encodeComponent, type FileStorage } from "../uidl/uploads.js";
import type { CallerIdentity } from "./request.js";

export const UPLOAD_PATH = "/mateu/v3/upload";
export const TARGET_PATH = UPLOAD_PATH + "/target";
export const TICKET_HEADER = "X-Mateu-Upload-Ticket";
export const FILE_NAME_HEADER = "X-Mateu-File-Name";
export const SECRET_ENV = "MATEU_UPLOADS_SECRET";
export const MAX_BYTES_ENV = "MATEU_UPLOADS_MAX_BYTES";
export const MAX_FILES_ENV = "MATEU_UPLOADS_MAX_FILES_PER_TICKET";
/** The size limit of a file whose field declares none, when a store is registered (100 MB). */
export const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;
export const TICKET_TTL_SECONDS = 8 * 60 * 60;
/** The reserved storage name of a field that keeps its file inline (a data URI). */
export const INLINE_STORAGE = "inline";
export const DEFAULT_MAX_FILES = 100;
/** Files a ticket of a SINGLE-file field may send: the file and a few replacements of it. */
export const SINGLE_FILE_USES = 10;
export const MAX_TRACKED_TICKETS = 10_000;
/** Code-point order (what the other servers sort by), never the locale's. */
function byCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const VERSION = "v1";

const b64 = (data: Buffer) => data.toString("base64url");

/** hex SHA-256 of `name \u0001 roles \u0001 groups \u0001 scopes \u0001 permissions` (sorted, comma-joined; anonymous = `null`). */
export function callerHash(identity: CallerIdentity | null | undefined): string {
  const joined = (v: string[] | undefined) => (identity ? [...(v ?? [])].map(String).sort(byCodePoint).join(",") : "");
  const name = identity?.name;
  const text = [name === undefined || name === null ? "null" : String(name), joined(identity?.roles), joined(identity?.groups), joined(identity?.scopes), joined(identity?.permissions)].join("\u0001");
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** `N bytes` / `N KB` / `N MB` / `N GB` (1024 base, integer when exact, else one decimal). */
export function formatSize(size: number): string {
  if (size < 1024) return `${size} bytes`;
  const units: [string, number][] = [
    ["KB", 1],
    ["MB", 2],
    ["GB", 3],
  ];
  for (const [unit, power] of units) {
    const scale = 1024 ** power;
    if (size < scale * 1024 || unit === "GB") return size % scale === 0 ? `${size / scale} ${unit}` : `${(size / scale).toFixed(1)} ${unit}`;
  }
  return `${size} bytes`;
}

/** The accept rule: `.ext` = the name's extension, `type/*` = the content-type prefix, else the exact type. */
export function accepts(accept: string | null | undefined, name: string | null | undefined, contentType: string | null | undefined): boolean {
  const entries = (accept ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e);
  if (!entries.length) return true;
  const fileName = (name ?? "").toLowerCase();
  const media = (contentType ?? "").split(";", 1)[0]!.trim().toLowerCase();
  return entries.some((e) => (e.startsWith(".") ? fileName.endsWith(e) : e.endsWith("/*") ? media.startsWith(e.slice(0, -1)) : media === e));
}

/** The type of a file known by its extension alone (see {@link storedType}). */
export const EXTENSION_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  tif: "image/tiff",
  tiff: "image/tiff",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  xml: "application/xml",
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  js: "text/javascript",
  md: "text/markdown",
  zip: "application/zip",
  gz: "application/gzip",
  tar: "application/x-tar",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

/**
 * The media type a file the accept rule allowed is STORED under. An entry that names a type
 * (image/*, application/pdf) checked the type the client declared, so that one is kept. A file
 * allowed by its extension alone was accepted on its NAME: the declared type was never checked
 * (a.png declared as text/html passed accept=".png"), and a store that serves a file under its
 * stored type would serve that one as a page. Such a file is stored as the type of its extension, or
 * as plain bytes when the server knows none for it. A field that accepts anything declares nothing
 * to hold the client to. (Java's UploadEndpoint.Accept.storedType.)
 */
export function storedType(accept: string | null | undefined, name: string | null | undefined, contentType: string): string {
  if (!(accept ?? "").trim()) return contentType;
  const byType = (accept ?? "")
    .split(",")
    .filter((e) => e.trim() && !e.trim().startsWith("."))
    .join(",");
  if (byType && accepts(byType, null, contentType)) return contentType;
  const file = name ?? "";
  const extension = file.includes(".") ? file.slice(file.lastIndexOf(".") + 1).toLowerCase() : "";
  return (Object.hasOwn(EXTENSION_TYPES, extension) && EXTENSION_TYPES[extension]) || "application/octet-stream";
}

/** The BARE name a store is handed: no directory part, no control characters, never `.`/`..`/empty. */
export function fileName(name: string | null | undefined): string {
  if (!name || !name.trim()) return "file";
  let bare = name.replace(/\\/g, "/");
  bare = bare.slice(bare.lastIndexOf("/") + 1);
  bare = [...bare].filter((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) !== 0x7f).join("").trim();
  return bare === "" || bare === "." || bare === ".." ? "file" : bare;
}

/** What a verified ticket allows. */
export interface Ticket {
  storage: string;
  fieldId: string;
  maxBytes: number;
  accept: string;
  multiple: boolean;
  caller: string;
  expires: number;
}

/** What a `@fileUpload()` declares. */
export interface FileUploadOptions {
  accept?: string;
  maxBytes?: number;
  multiple?: boolean;
  storage?: string;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The registered stores + the ticket secret. */
// A seal's payload version, and the purpose its signature is computed for: a ticket never passes for
// a seal, nor a seal for a ticket.
const SEAL_VERSION = "s1";
/** A seal with a seventh part: the values its caller may not read, encrypted. */
const SEAL_VERSION_HIDING = "s2";
/** In an opened seal's scope: the names that came encrypted, so the next seal hides them too. */
export const HIDDEN = "_hidden";
const SEAL_PURPOSE = "seal|";

/** What a page fixed for a list it embeds: the list's type, where it embeds it, the values. */
export interface Seal {
  islandType: string;
  origin: string;
  scope: Json;
  caller: string;
  expires: number;
}

export class Uploads {
  readonly storages: FileStorage[];
  readonly defaultMaxBytes: number;
  readonly maxFilesPerTicket: number;
  private readonly secret: Buffer;
  private readonly uses = new Map<string, number>();

  constructor(storages: FileStorage[] = [], options: { secret?: string; defaultMaxBytes?: number; maxFilesPerTicket?: number } = {}) {
    this.storages = storages.filter((s) => s);
    const configured = options.secret || process.env[SECRET_ENV];
    // fine for one instance; a multi-instance deployment must set the secret
    this.secret = configured ? Buffer.from(configured, "utf8") : randomBytes(32);
    const max = options.defaultMaxBytes ?? Number.parseInt(process.env[MAX_BYTES_ENV] ?? "", 10);
    this.defaultMaxBytes = Number.isFinite(max) && max > 0 ? max : DEFAULT_MAX_BYTES;
    const files = options.maxFilesPerTicket ?? Number.parseInt(process.env[MAX_FILES_ENV] ?? "", 10);
    this.maxFilesPerTicket = Number.isFinite(files) && files > 0 ? files : DEFAULT_MAX_FILES;
  }

  /** Counts one file against `ticket`: false once it sent its share. */
  consume(ticket: string, claims: Ticket): boolean {
    const cap = claims.multiple ? this.maxFilesPerTicket : Math.min(SINGLE_FILE_USES, this.maxFilesPerTicket);
    const key = createHash("sha256").update(ticket).digest("hex");
    const n = this.uses.get(key) ?? 0;
    this.uses.delete(key);
    if (n >= cap) {
      this.uses.set(key, n);
      return false;
    }
    this.uses.set(key, n + 1);
    while (this.uses.size > MAX_TRACKED_TICKETS) this.uses.delete(this.uses.keys().next().value as string);
    return true;
  }

  /** The store a field names; blank = the default one (named `""`, or the only one). */
  storeFor(name: string | null | undefined): FileStorage | undefined {
    const wanted = (name ?? "").trim();
    const found = this.storages.find((s) => (s.name ?? "") === wanted);
    if (found) return found;
    return !wanted && this.storages.length === 1 ? this.storages[0] : undefined;
  }

  private sign(payloadB64: string): string {
    return b64(createHmac("sha256", this.secret).update(payloadB64, "ascii").digest());
  }

  issue(storage: string, fieldId: string, maxBytes: number, accept: string, multiple: boolean, identity: CallerIdentity | null | undefined, now = Date.now() / 1000): string {
    const expires = Math.trunc(now) + TICKET_TTL_SECONDS;
    const payload = [VERSION, encodeComponent(storage ?? ""), encodeComponent(fieldId ?? ""), String(Math.trunc(maxBytes)), encodeComponent(accept ?? ""), multiple ? "1" : "0", callerHash(identity), String(expires)].join("|");
    const payloadB64 = b64(Buffer.from(payload, "utf8"));
    return payloadB64 + "." + this.sign(payloadB64);
  }

  /** The ticket's claims when it is ours, intact, unexpired and the caller's; else undefined. */
  verify(ticket: string | null | undefined, identity: CallerIdentity | null | undefined, now = Date.now() / 1000): Ticket | undefined {
    if (!ticket || ticket.split(".").length !== 2 || !/^[\x20-\x7e]+$/.test(ticket)) return undefined;
    const [payloadB64, signature] = ticket.split(".") as [string, string];
    if (!safeEqual(this.sign(payloadB64), signature)) return undefined;
    const parts = Buffer.from(payloadB64, "base64url").toString("utf8").split("|");
    if (parts.length !== 8 || parts[0] !== VERSION || !/^-?\d+$/.test(parts[3]!) || !/^-?\d+$/.test(parts[7]!)) return undefined;
    const claims: Ticket = {
      storage: decodeComponent(parts[1]!),
      fieldId: decodeComponent(parts[2]!),
      maxBytes: Number(parts[3]),
      accept: decodeComponent(parts[4]!),
      multiple: parts[5] === "1",
      caller: parts[6]!,
      expires: Number(parts[7]),
    };
    if (claims.expires <= Math.trunc(now)) return undefined;
    if (!safeEqual(claims.caller, callerHash(identity))) return undefined;
    return claims;
  }

  /** The seal of what a page fixes for a list it embeds (`scopeSeals`): signed with the tickets'
   *  secret, for its own purpose (a ticket never passes for a seal), bound to the list's type, where
   *  the page embeds it, the caller and {@link TICKET_TTL_SECONDS}. */
  issueSeal(islandType: string, origin: string, scope: Json, identity: CallerIdentity | null | undefined, now = Date.now() / 1000, unreadable: string[] = []): string {
    // a seal travels through the browser: what the caller may not read of it goes encrypted
    const names = new Set([...unreadable, ...((scope[HIDDEN] as string[] | undefined) ?? [])]);
    const hiding = Object.fromEntries(Object.entries(scope).filter(([k]) => names.has(k)));
    scope = Object.fromEntries(Object.entries(scope).filter(([k]) => !names.has(k) && k !== HIDDEN));
    const hides = Object.keys(hiding).length > 0;
    const expires = Math.trunc(now) + TICKET_TTL_SECONDS;
    // Code-unit order, as Python's sort_keys: the same scope always signs the same, whatever the locale.
    const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    const sorted = Object.fromEntries(Object.keys(scope).sort(byCodeUnit).map((k) => [k, scope[k]]));
    const about = [hides ? SEAL_VERSION_HIDING : SEAL_VERSION, encodeComponent(islandType), encodeComponent(origin), encodeComponent(JSON.stringify(sorted)), callerHash(identity), String(expires)].join("|");
    const payload = hides ? about + "|" + this.conceal(JSON.stringify(hiding), about) : about;
    const payloadB64 = b64(Buffer.from(payload, "utf8"));
    return payloadB64 + "." + this.sign(SEAL_PURPOSE + payloadB64);
  }

  /** AES-GCM with a nonce of its own, under a key derived from the secret for nothing else. `about` is the
   *  rest of the seal (list, place, readable values, caller, expiry): the values open with it and no other. */
  private conceal(values: string, about: string): string {
    // filled up with blanks, which JSON ignores, to the next block: what is encrypted keeps its length, and a
    // yes or a no would be told by it
    const bytes = Buffer.from(values, "utf8");
    const plain = Buffer.concat([bytes, Buffer.alloc(256 - (bytes.length % 256), " ")]);
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.derived("seal-key|"), nonce);
    cipher.setAAD(Buffer.from(about, "utf8"));
    return b64(Buffer.concat([nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]));
  }

  private reveal(concealed: string, about: string): string {
    const bytes = Buffer.from(concealed, "base64url");
    if (bytes.length < 28) throw new Error("not a seal's values");
    const cipher = createDecipheriv("aes-256-gcm", this.derived("seal-key|"), bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(about, "utf8"));
    cipher.setAuthTag(bytes.subarray(-16));
    return cipher.update(bytes.subarray(12, -16), undefined, "utf8") + cipher.final("utf8");
  }

  private derived(use: string): Buffer {
    return createHmac("sha256", this.secret).update(use, "utf8").digest();
  }

  /** What a seal fixes when it is ours, intact, unexpired and the caller's; else undefined. */
  openSeal(seal: unknown, identity: CallerIdentity | null | undefined, now = Date.now() / 1000): Seal | undefined {
    if (typeof seal !== "string" || seal.split(".").length !== 2 || !/^[\x20-\x7e]+$/.test(seal)) return undefined;
    const [payloadB64, signature] = seal.split(".") as [string, string];
    if (!safeEqual(this.sign(SEAL_PURPOSE + payloadB64), signature)) return undefined;
    const parts = Buffer.from(payloadB64, "base64url").toString("utf8").split("|");
    const hides = parts[0] === SEAL_VERSION_HIDING;
    if (parts.length !== (hides ? 7 : 6) || !(hides || parts[0] === SEAL_VERSION) || !/^\d+$/.test(parts[5]!)) return undefined;
    let scope: unknown;
    try {
      scope = JSON.parse(decodeComponent(parts[3]!));
      if (hides) {
        const hidden = JSON.parse(this.reveal(parts[6]!, parts.slice(0, 6).join("|"))) as Json;
        scope = { ...(scope as Json), ...hidden, [HIDDEN]: Object.keys(hidden) };
      }
    } catch {
      return undefined;
    }
    if (!scope || typeof scope !== "object" || Array.isArray(scope)) return undefined;
    const opened: Seal = { islandType: decodeComponent(parts[1]!), origin: decodeComponent(parts[2]!), scope: scope as Json, caller: parts[4]!, expires: Number(parts[5]) };
    if (opened.expires <= Math.trunc(now)) return undefined;
    if (!safeEqual(opened.caller, callerHash(identity))) return undefined;
    return opened;
  }

  /** The attributes a `@fileUpload()` field carries: the declared ones, then uploadUrl/uploadTicket/uploadDirect. */
  fieldAttributes(marker: FileUploadOptions, fieldId: string, multiple: boolean, readOnly: boolean, identity: CallerIdentity | null | undefined): Json[] {
    const out: Json[] = [];
    const accept = marker.accept ?? "";
    const declaredMax = Math.trunc(marker.maxBytes ?? 0);
    const storage = marker.storage ?? "";
    if (accept) out.push({ key: "accept", value: accept });
    if (declaredMax > 0) out.push({ key: "maxBytes", value: String(declaredMax) });
    if (multiple) out.push({ key: "multiple", value: "true" });
    if (storage.trim()) out.push({ key: "storage", value: storage });
    const store = storage.trim() === INLINE_STORAGE ? undefined : this.storeFor(storage);
    if (!store || readOnly) return out;
    out.push({ key: "uploadUrl", value: UPLOAD_PATH });
    out.push({ key: "uploadTicket", value: this.issue(store.name ?? "", fieldId, declaredMax > 0 ? declaredMax : this.defaultMaxBytes, accept, multiple, identity) });
    if (store.directUploads) out.push({ key: "uploadDirect", value: "true" });
    return out;
  }
}
