// File uploads through the application's FileStorage (EXPERIMENTAL) — the TypeScript mirror of
// Python's test_file_uploads.py: the reference value, the ticket the mapper issues, and the two
// endpoints (POST /mateu/v3/upload, POST /mateu/v3/upload/target).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, test } from "vitest";
import { createMateuRequestListener } from "../src/adapters/node.js";
import { callerHash } from "../src/core/uploads.js";
import {
  FILE_UPLOAD_INLINE,
  fileUpload,
  formatSize,
  IncomingFile,
  MateuHttp,
  readOnly,
  StoredFile,
  title,
  ui,
  uploadAccepts,
  type CallerIdentity,
  type FileStorage,
  type UploadTarget,
} from "../src/index.js";

@ui("/uploads-form")
@title("Uploads")
class UploadsForm {
  @fileUpload({ accept: ".pdf,image/*", maxBytes: 20 }) contract: string | null = null;
  @fileUpload() photos: string[] = [];
  @fileUpload() @readOnly() locked: string | null = null;
  @fileUpload({ storage: "archive" }) archive: string | null = null;
  @fileUpload({ accept: ".csv", storage: FILE_UPLOAD_INLINE }) inline: string | null = null;
}

class MemoryStorage implements FileStorage {
  readonly files = new Map<string, [IncomingFile, Uint8Array]>();
  async store(file: IncomingFile): Promise<StoredFile> {
    const data = await file.read();
    const id = `f${this.files.size + 1}`;
    this.files.set(id, [file, data]);
    return new StoredFile(id, file.name, file.contentType, data.length, `https://files.example.com/${id}`);
  }
}

class BrokenStorage implements FileStorage {
  store(): never {
    throw new Error("disk on fire");
  }
}

class DirectStorage extends MemoryStorage {
  readonly directUploads = true;
  uploadTarget(upload: { name: string; contentType: string; size: number }): UploadTarget {
    return { url: "https://bucket.example.com/put/1", file: new StoredFile("d1", upload.name, upload.contentType, upload.size), headers: { "x-amz-acl": "private" } };
  }
}

const quiet = { error: () => {}, warn: () => {} };
type J = Record<string, unknown>;

function mateu(...storages: FileStorage[]): MateuHttp {
  return new MateuHttp([UploadsForm], { logger: quiet, fileStorages: storages, uploadsSecret: "test-secret" });
}

function* walk(node: unknown): Generator<J> {
  if (!node || typeof node !== "object") return;
  const n = node as J;
  yield n;
  const meta = n["metadata"] as J | undefined;
  if (meta && typeof meta["content"] === "object") yield* walk(meta["content"]);
  for (const c of (n["children"] as unknown[]) ?? []) yield* walk(c);
}

async function attributes(m: MateuHttp, fieldId: string, principal: CallerIdentity | null = null): Promise<Record<string, string>> {
  const out = await m.handle({ method: "POST", path: "/mateu/v3/sync/uploads-form", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/uploads-form", actionId: "" }), principal });
  const component = (JSON.parse(String(out.body)) as J)["fragments"] as J[];
  for (const c of walk(component[0]!["component"])) {
    const meta = c["metadata"] as J | undefined;
    if (meta?.["type"] === "FormField" && meta["fieldId"] === fieldId) return Object.fromEntries(((meta["attributes"] as J[]) ?? []).map((a) => [a["key"], a["value"]]));
  }
  throw new Error(`no field ${fieldId}`);
}

function upload(m: MateuHttp, ticket: string | undefined, data: string | Uint8Array = "%PDF-1.4", name = "contract.pdf", contentType = "application/pdf", principal: CallerIdentity | null = null, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": contentType, "x-mateu-file-name": name, ...extra };
  if (ticket !== undefined) headers["x-mateu-upload-ticket"] = ticket;
  return m.handle({ method: "POST", path: "/mateu/v3/upload", headers, body: data, principal });
}

const json = (out: { body: unknown }) => JSON.parse(String(out.body)) as J;

describe("the reference value", () => {
  test("round-trips spaces, unicode and plus", () => {
    const f = new StoredFile("a b+c/ñ", "Informe 2026 + anexo ñ.pdf", "application/pdf", 1234, "https://x.example.com/a?b=1&c=2");
    const value = f.toValue();
    expect(value).toBe("mateu-file:a%20b%2Bc%2F%C3%B1?name=Informe%202026%20%2B%20anexo%20%C3%B1.pdf&type=application%2Fpdf&size=1234&url=https%3A%2F%2Fx.example.com%2Fa%3Fb%3D1%26c%3D2");
    expect(StoredFile.parse(value)).toEqual(f);
    expect(StoredFile.parse("mateu-file:x?name=a+b")).toEqual(new StoredFile("x", "a+b", undefined, -1, undefined));
    expect(new StoredFile("x").toValue()).toBe("mateu-file:x");
    expect(StoredFile.parse("data:text/plain;base64,AA==")).toBeUndefined();
    expect(StoredFile.parse(null)).toBeUndefined();
  });

  test("sizes, the accept rule and the caller hash", () => {
    expect(formatSize(512)).toBe("512 bytes");
    expect(formatSize(20 * 1024 * 1024)).toBe("20 MB");
    expect(formatSize(1536)).toBe("1.5 KB");
    expect(formatSize(3 * 1024 ** 3)).toBe("3 GB");
    expect(uploadAccepts(".PDF", "a.pdf", "x/y")).toBe(true);
    expect(uploadAccepts("image/*", "a", "image/png; q=1")).toBe(true);
    expect(uploadAccepts("application/pdf", "a", "Application/PDF")).toBe(true);
    expect(uploadAccepts(".pdf,image/*", "a.txt", "text/plain")).toBe(false);
    expect(uploadAccepts("", "a", "b")).toBe(true);
    expect(callerHash({ name: "u", roles: ["b", "a"] })).toBe(callerHash({ name: "u", roles: ["a", "b"] }));
    expect(callerHash(null)).not.toBe(callerHash({ name: "u" }));
  });
});

describe("the ticket the mapper issues", () => {
  test("no store means no ticket attributes", async () => {
    expect(await attributes(mateu(), "contract")).toEqual({ accept: ".pdf,image/*", maxBytes: "20" });
    expect(await attributes(mateu(), "photos")).toEqual({ multiple: "true" });
  });

  test("a ticket is issued only with a store and never on a read-only field", async () => {
    const attrs = await attributes(mateu(new MemoryStorage()), "contract");
    expect(attrs["uploadUrl"]).toBe("/mateu/v3/upload");
    expect(attrs["uploadTicket"]).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(attrs["uploadDirect"]).toBeUndefined();
    expect((await attributes(mateu(new MemoryStorage()), "locked"))["uploadTicket"]).toBeUndefined();
    // a field naming a store nobody registered gets none
    expect((await attributes(mateu(new MemoryStorage()), "archive"))["uploadTicket"]).toBeUndefined();
  });

  test("a direct store says so; an inline field never gets a ticket", async () => {
    expect((await attributes(mateu(new DirectStorage()), "contract"))["uploadDirect"]).toBe("true");
    const inline = await attributes(mateu(new MemoryStorage()), "inline");
    expect(inline).toEqual({ accept: ".csv", storage: "inline" });
  });
});

describe("the upload endpoints", () => {
  test("an upload streams into the store and answers the reference", async () => {
    const store = new MemoryStorage();
    const m = mateu(store);
    const ticket = (await attributes(m, "contract"))["uploadTicket"];
    const out = await upload(m, ticket);
    expect(out.status).toBe(200);
    expect(json(out)).toEqual({
      value: "mateu-file:f1?name=contract.pdf&type=application%2Fpdf&size=8&url=https%3A%2F%2Ffiles.example.com%2Ff1",
      file: { id: "f1", name: "contract.pdf", contentType: "application/pdf", size: 8, url: "https://files.example.com/f1" },
    });
    expect(Buffer.from(store.files.get("f1")![1]).toString()).toBe("%PDF-1.4");
  });

  test("a missing or forged ticket is 403; a ticket belongs to its caller", async () => {
    const m = mateu(new MemoryStorage());
    expect((await upload(m, undefined)).status).toBe(403);
    expect((await upload(m, "abc.def")).status).toBe(403);
    expect((await upload(m, "ñ.x")).status).toBe(403);
    const ticket = (await attributes(m, "contract", { name: "ana" }))["uploadTicket"];
    expect((await upload(m, ticket, undefined, undefined, undefined, { name: "bob" })).status).toBe(403);
    expect((await upload(m, ticket, undefined, undefined, undefined, { name: "ana" })).status).toBe(200);
  });

  test("over the limit is 413 (declared or while streaming), not accepted is 415", async () => {
    const m = mateu(new MemoryStorage());
    const ticket = (await attributes(m, "contract"))["uploadTicket"];
    const big = await upload(m, ticket, "x".repeat(21));
    expect(big.status).toBe(413);
    expect(json(big)).toEqual({ error: "Too large", message: "This file is too large (max 20 bytes)." });
    expect((await upload(m, ticket, "x", "a.pdf", "application/pdf", null, { "content-length": "999" })).status).toBe(413);
    expect((await upload(m, ticket, "x", "a.txt", "text/plain")).status).toBe(415);
  });

  test("a store failure goes through the error boundary, never the raw exception", async () => {
    const m = mateu(new BrokenStorage());
    const out = await upload(m, (await attributes(m, "contract"))["uploadTicket"]);
    expect(out.status).toBe(500);
    expect(String(out.body)).not.toContain("disk on fire");
    expect(json(out)["message"]).toMatch(/^An unexpected error occurred\. Reference: /);
  });

  test("the store gets a bare file name", async () => {
    const store = new MemoryStorage();
    const m = mateu(store);
    await upload(m, (await attributes(m, "contract"))["uploadTicket"], "%PDF", "..%2F..%2Fetc%2Fpasswd.pdf");
    expect(store.files.get("f1")![0].name).toBe("passwd.pdf");
  });

  test("a single-file ticket sends its share of files, then 429", async () => {
    const m = mateu(new MemoryStorage());
    const ticket = (await attributes(m, "contract"))["uploadTicket"];
    for (let i = 0; i < 10; i++) expect((await upload(m, ticket)).status).toBe(200);
    expect((await upload(m, ticket)).status).toBe(429);
  });

  test("a direct store issues a target; a streaming store issues none; a bad body is 400", async () => {
    const direct = mateu(new DirectStorage());
    const ticket = (await attributes(direct, "contract"))["uploadTicket"]!;
    const target = (m: MateuHttp, t: string, body: string) => m.handle({ method: "POST", path: "/mateu/v3/upload/target", headers: { "content-type": "application/json", "x-mateu-upload-ticket": t }, body });
    const out = await target(direct, ticket, JSON.stringify({ name: "c.pdf", contentType: "application/pdf", size: 10 }));
    expect(json(out)).toEqual({
      url: "https://bucket.example.com/put/1",
      method: "PUT",
      headers: { "x-amz-acl": "private" },
      value: "mateu-file:d1?name=c.pdf&type=application%2Fpdf&size=10",
      file: { id: "d1", name: "c.pdf", contentType: "application/pdf", size: 10, url: null },
    });
    expect((await target(direct, ticket, "[1]")).status).toBe(400);
    const streaming = mateu(new MemoryStorage());
    const t2 = (await attributes(streaming, "contract"))["uploadTicket"]!;
    expect((await target(streaming, t2, JSON.stringify({ name: "c.pdf", contentType: "application/pdf", size: 1 }))).status).toBe(404);
  });

  describe("through node:http", () => {
    let server: Server | undefined;
    afterEach(() => server?.close());

    test("the body is streamed into the store, and a body past the limit is 413", async () => {
      const store = new MemoryStorage();
      const m = mateu(store);
      server = createServer(createMateuRequestListener(m));
      await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const ticket = (await attributes(m, "contract"))["uploadTicket"]!;
      const headers = { "content-type": "application/pdf", "x-mateu-file-name": "c.pdf", "x-mateu-upload-ticket": ticket };
      const ok = await fetch(`${base}/mateu/v3/upload`, { method: "POST", headers, body: "%PDF-1.4" });
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as J)["value"]).toMatch(/^mateu-file:f1\?/);
      const big = await fetch(`${base}/mateu/v3/upload`, { method: "POST", headers, body: "x".repeat(50) });
      expect(big.status).toBe(413);
    });
  });
});
