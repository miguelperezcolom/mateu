// A file accepted by its extension is not stored under the type the client declares.
// `accept: ".pdf"` accepts on the file NAME: the Content-Type of the upload was never checked for
// such an entry, yet it reached the FileStorage as the file's type — `a.pdf` declared as
// `text/html` was stored as text/html, and a store that serves a file under its stored type would
// serve it as a page of the application's origin (Java's UploadEndpoint.Accept.storedType).
import { expect, test } from "vitest";
import { storedType } from "../src/core/uploads.js";
import { fileUpload, IncomingFile, MateuHttp, StoredFile, ui, type FileStorage } from "../src/index.js";

@ui("/stored-type-form")
class StoredTypeForm {
  @fileUpload({ accept: ".pdf,image/*" }) contract: string | null = null;
  @fileUpload() photos: string[] = [];
}

class MemoryStorage implements FileStorage {
  readonly types: string[] = [];
  async store(file: IncomingFile): Promise<StoredFile> {
    const data = await file.read();
    this.types.push(file.contentType);
    return new StoredFile(`f${this.types.length}`, file.name, file.contentType, data.length);
  }
}

type J = Record<string, unknown>;
function attributesOf(node: unknown, fieldId: string): Record<string, string> | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const found = attributesOf(n, fieldId);
      if (found) return found;
    }
    return undefined;
  }
  if (!node || typeof node !== "object") return undefined;
  const c = node as J;
  const meta = c["metadata"] as J | undefined;
  if (meta?.["type"] === "FormField" && meta["fieldId"] === fieldId) return Object.fromEntries(((meta["attributes"] as J[]) ?? []).map((a) => [a["key"], a["value"]])) as Record<string, string>;
  for (const v of Object.values(c)) {
    const found = attributesOf(v, fieldId);
    if (found) return found;
  }
  return undefined;
}

test("the store is told the type the field checked, never one it did not", async () => {
  const store = new MemoryStorage();
  const m = new MateuHttp([StoredTypeForm], { logger: { error: () => {}, warn: () => {} }, fileStorages: [store], uploadsSecret: "s" });
  const page = await m.handle({ method: "POST", path: "/mateu/v3/sync/stored-type-form", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/stored-type-form", actionId: "" }), principal: null });
  const form = JSON.parse(String(page.body));
  const upload = async (field: string, name: string, contentType: string) => {
    const res = await m.handle({ method: "POST", path: "/mateu/v3/upload", headers: { "content-type": contentType, "x-mateu-file-name": name, "x-mateu-upload-ticket": attributesOf(form, field)!["uploadTicket"]! }, body: "<script>1</script>", principal: null });
    expect(res.status).toBe(200);
    return JSON.parse(String(res.body)).file.contentType as string;
  };
  expect(await upload("contract", "a.pdf", "text/html")).toBe("application/pdf");
  // accepted by its TYPE: the declared type is the one the field allowed, and it is kept
  expect(await upload("contract", "a.bin", "image/png")).toBe("image/png");
  // a field that accepts anything declares nothing to hold the client to
  expect(await upload("photos", "a.png", "text/x-own")).toBe("text/x-own");
  expect(store.types).toEqual(["application/pdf", "image/png", "text/x-own"]);
});

test("an extension the server knows no type for is bytes, not what the client says", () => {
  expect(storedType(".png,.heic", "a.heic", "text/html")).toBe("application/octet-stream");
  expect(storedType(".png,.heic", "A.PNG", "text/html")).toBe("image/png");
  expect(storedType(".png,application/pdf", "a.bin", "application/pdf; q=1")).toBe("application/pdf; q=1");
  expect(storedType("", "a.png", "text/x-own")).toBe("text/x-own");
});
