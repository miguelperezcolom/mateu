// Where an action's Document waits until the browser fetches it, and the answer that hands it out (Java's
// DocumentStore, DocumentDownloads and DocumentCommands). The token (256 random bits) is the capability: minted only
// in the answer to an action the caller was allowed to run, valid ONCE and for a short time. The store is bounded
// (500 documents, 256 MB of eager content, the oldest dropped first), in memory and per process.
import { randomBytes } from "node:crypto";
import type { Document, DocumentContent, DocumentDisposition } from "../uidl/documents.js";

export const DOCUMENTS_PATH = "/mateu/v3/documents/";
const MAX_ENTRIES = 500;
const MAX_PARKED_BYTES = 256 * 1024 * 1024;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const TCHARS = "[!#$&^_.+A-Za-z0-9-]";
const MEDIA_TYPE = new RegExp(`^${TCHARS}{1,127}/${TCHARS}{1,127}(\\s*;\\s*${TCHARS}{1,127}=(${TCHARS}{1,127}|"[^"\\\\\\x00-\\x1f\\x7f]{0,127}"))*$`);

const fromEnv = (name: string, fallback: number): number => {
  const n = Number((process.env[name] ?? "").trim() || NaN);
  return Number.isFinite(n) ? n : fallback;
};

export interface Parked {
  filename: string;
  mediaType: string;
  disposition: DocumentDisposition;
  content: DocumentContent;
  eagerBytes: number;
  expiresAt: number;
}

export class DocumentStore {
  private readonly parked = new Map<string, Parked>();
  private bytes = 0;

  constructor(
    private readonly ttlSeconds = fromEnv("MATEU_DOCUMENTS_TTL_SECONDS", 300),
    private readonly clock: () => number = Date.now,
    private readonly maxEntries = MAX_ENTRIES,
  ) {}

  park(d: Document): string {
    this.purge();
    const eagerBytes = typeof d.content === "function" ? 0 : d.content.length;
    const token = randomBytes(32).toString("base64url");
    this.parked.set(token, { filename: d.filename, mediaType: d.mediaType, disposition: d.disposition, content: d.content, eagerBytes, expiresAt: this.clock() + this.ttlSeconds * 1000 });
    this.bytes += eagerBytes;
    for (const [oldest, p] of this.parked) {
      if (this.parked.size <= this.maxEntries && this.bytes <= MAX_PARKED_BYTES) break;
      this.parked.delete(oldest);
      this.bytes -= p.eagerBytes;
    }
    return token;
  }

  /** The document under `token`, once; undefined when unknown, taken or expired. */
  take(token: string): Parked | undefined {
    const found = this.parked.get(token);
    if (!found) return undefined;
    this.parked.delete(token);
    this.bytes -= found.eagerBytes;
    return this.clock() < found.expiresAt ? found : undefined;
  }

  private purge(): void {
    const now = this.clock();
    for (const [token, p] of this.parked) {
      if (now < p.expiresAt) continue;
      this.parked.delete(token);
      this.bytes -= p.eagerBytes;
    }
  }
}

/** The store the endpoint serves from. */
export const documentStore = new DocumentStore();

export function safeFilename(filename: string | null | undefined): string {
  const clean = Array.from((filename ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029/\\]/gu, "_").trim().replace(/^\.+/, "")).slice(0, 200).join("");
  return clean.trim() ? clean : "document";
}

export function safeMediaType(mediaType: string | null | undefined): string {
  const trimmed = (mediaType ?? "").trim();
  return MEDIA_TYPE.test(trimmed) ? trimmed : "application/octet-stream";
}

/** A type a browser would RUN rather than show: never inlined into the app's origin, served sandboxed. */
function isActive(mediaType: string): boolean {
  const base = mediaType.split(";")[0]!.trim().toLowerCase();
  return base === "text/html" || base === "text/xsl" || /xml|svg|javascript/.test(base);
}

export function contentDisposition(disposition: DocumentDisposition, filename: string): string {
  const clean = safeFilename(filename);
  const ascii = clean.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const extended = [...Buffer.from(clean, "utf8")]
    .map((b) => (/[A-Za-z0-9!#$&+\-.^_`|~]/.test(String.fromCharCode(b)) && b < 128 ? String.fromCharCode(b) : "%" + b.toString(16).toUpperCase().padStart(2, "0")))
    .join("");
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${extended}`;
}

/** The DownloadFile payload of a document: inline (base64) when small, a single-use URL when large, lazy or active. */
export function toFileDownload(document: Document, baseUrl: string, store: DocumentStore = documentStore, inlineMax = fromEnv("MATEU_DOCUMENTS_INLINE_MAX_BYTES", 256 * 1024)): Record<string, unknown> {
  const filename = safeFilename(document.filename);
  const mimeType = safeMediaType(document.mediaType);
  const rest = { disposition: document.disposition, print: document.print };
  if (typeof document.content !== "function" && document.content.length <= inlineMax && !isActive(mimeType)) {
    return { filename, mimeType, base64Content: Buffer.from(document.content).toString("base64"), ...rest };
  }
  return { filename, mimeType, url: baseUrl.replace(/\/+$/, "") + DOCUMENTS_PATH + store.park(document), ...rest };
}

export interface ServedDocument {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array | string;
}

/** `GET <baseUrl>/mateu/v3/documents/<token>`: single use, never cached or sniffed, an active type sandboxed. */
export async function serveDocument(token: string, onError: (e: unknown) => void, store: DocumentStore = documentStore): Promise<ServedDocument> {
  const noStore = { "Cache-Control": "no-store" };
  const found = TOKEN.test(token) ? store.take(token) : undefined;
  if (!found) return { status: 404, headers: noStore, body: "" };
  let body: Uint8Array;
  try {
    body = (typeof found.content === "function" ? await found.content() : found.content) ?? new Uint8Array();
  } catch (e) {
    onError(e);
    return { status: 500, headers: noStore, body: "" };
  }
  const mediaType = safeMediaType(found.mediaType);
  const headers: Record<string, string> = {
    "Content-Type": mediaType,
    "Content-Disposition": contentDisposition(found.disposition, found.filename),
    ...noStore,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (isActive(mediaType)) headers["Content-Security-Policy"] = "sandbox";
  return { status: 200, headers, body };
}
