// The file storage port (EXPERIMENTAL) — Java's FileStorage / IncomingFile / UploadRequest /
// UploadTarget / StoredFile, Python's mateu_ui.uidl.uploads (contract:
// design/uploads/file-uploads-contract.md).
//
// Mateu ships the UI of uploading a file — the field, the progress, the endpoint — but no storage:
// the application writes the bytes somewhere. Implement `FileStorage` and pass it as
// `fileStorages: [new MyStorage()]`. A `@fileUpload()` field then uploads to POST
// /mateu/v3/upload and its value becomes a REFERENCE (`mateu-file:<id>?name=…`), never the bytes.
// A reference arriving in the component state is CLIENT DATA: resolve it through your store and
// check the caller may read that file.
import type { RequestContext } from "../core/request.js";

/** The scheme of a stored file's reference value. */
export const FILE_VALUE_PREFIX = "mateu-file:";

/** Percent-encoded UTF-8, escaping every byte outside `A-Za-z0-9-._~`. */
export function encodeComponent(text: string): string {
  return encodeURIComponent(text).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

/** Decodes `%XX` only — `+` stays a literal plus. */
export function decodeComponent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A file being uploaded: its name, content type, size (-1 when unknown) and its bytes, read once. */
export class IncomingFile {
  constructor(
    readonly name: string,
    readonly contentType: string,
    readonly size: number,
    /** The bytes, chunk by chunk; reading past the field's limit throws and the upload answers 413. */
    readonly content: AsyncIterable<Uint8Array>,
  ) {}

  [Symbol.asyncIterator](): AsyncIterator<Uint8Array> {
    return this.content[Symbol.asyncIterator]();
  }

  /** Every byte of the file at once (convenient for small files; stream big ones). */
  async read(): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    for await (const c of this.content) chunks.push(c);
    return Buffer.concat(chunks);
  }
}

/** What a client asks a pre-signed target for. */
export interface UploadRequest {
  name: string;
  contentType: string;
  size: number;
}

/** A stored file: the store's id plus what a client shows (name, type, size, a link). */
export class StoredFile {
  constructor(
    readonly id: string,
    readonly name?: string | null,
    readonly contentType?: string | null,
    readonly size: number = -1,
    readonly url?: string | null,
  ) {}

  /** `mateu-file:<id>?name=…&type=…&size=…&url=…` — absent params omitted, each percent-encoded. */
  toValue(): string {
    const params: string[] = [];
    if (this.name) params.push("name=" + encodeComponent(this.name));
    if (this.contentType) params.push("type=" + encodeComponent(this.contentType));
    if (this.size !== undefined && this.size !== null && this.size >= 0) params.push("size=" + this.size);
    if (this.url) params.push("url=" + encodeComponent(this.url));
    return FILE_VALUE_PREFIX + encodeComponent(this.id ?? "") + (params.length ? "?" + params.join("&") : "");
  }

  /** The stored file a reference value names; undefined for anything that is not one. */
  static parse(value: unknown): StoredFile | undefined {
    if (typeof value !== "string" || !value.startsWith(FILE_VALUE_PREFIX)) return undefined;
    const rest = value.slice(FILE_VALUE_PREFIX.length);
    const q = rest.indexOf("?");
    const rawId = q >= 0 ? rest.slice(0, q) : rest;
    const query = q >= 0 ? rest.slice(q + 1) : "";
    const params = new Map<string, string>();
    for (const pair of query ? query.split("&") : []) {
      const eq = pair.indexOf("=");
      const key = eq >= 0 ? pair.slice(0, eq) : pair;
      if (key && !params.has(key)) params.set(key, decodeComponent(eq >= 0 ? pair.slice(eq + 1) : ""));
    }
    const size = params.has("size") && /^-?\d+$/.test(params.get("size")!) ? Number(params.get("size")) : -1;
    return new StoredFile(decodeComponent(rawId), params.get("name"), params.get("type"), size, params.get("url"));
  }

  /** The `file` object of the upload endpoints' answers. */
  toJson(): Record<string, unknown> {
    return { id: this.id, name: this.name ?? null, contentType: this.contentType ?? null, size: this.size, url: this.url ?? null };
  }
}

/** A pre-signed target: the client sends the bytes to `url` and, on a 2xx, commits `file`'s reference. */
export interface UploadTarget {
  url: string;
  file: StoredFile;
  method?: string;
  headers?: Record<string, string>;
}

/**
 * The storage port the application implements (Mateu ships no S3 / Azure / disk adapter).
 * `name` is what a `@fileUpload({ storage })` names (`""` = the default store); `directUploads` +
 * `uploadTarget` let a store issue pre-signed targets the browser sends the bytes straight to.
 */
export interface FileStorage {
  readonly name?: string;
  readonly directUploads?: boolean;
  store(file: IncomingFile, request: RequestContext): Promise<StoredFile> | StoredFile;
  uploadTarget?(upload: UploadRequest, request: RequestContext): Promise<UploadTarget | null | undefined> | UploadTarget | null | undefined;
}
