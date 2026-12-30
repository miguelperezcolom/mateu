// Documents returned by actions (Java's Document / DocumentStore / DocumentDownloads): small ones travel in the
// answer; large, lazy and active ones are fetched once, within their time, with headers that cannot be abused.
import { describe, expect, test } from "vitest";
import { createMateu } from "../src/http/server.js";
import { contentDisposition, DocumentStore, safeMediaType, serveDocument, toFileDownload } from "../src/core/documents.js";
import { button, Document, eyesOnly, typeName, ui, UICommand } from "../src/index.js";

type J = Record<string, any>;

@ui("docs")
class Docs {
  @button() small() {
    return Document.pdf("a.pdf", Buffer.from("small"));
  }
  @button() later() {
    return Document.lazy("big.csv", "text/csv", async () => Buffer.from("a,b"));
  }
  @button() page() {
    return Document.inline("p.html", "text/html", Buffer.from("<b>x</b>"));
  }
  @button() plain() {
    return UICommand.downloadFile("t.txt", "text/plain", Buffer.from("t"));
  }
  @button() @eyesOnly({ roles: ["boss"] }) secret() {
    return Document.pdf("s.pdf", Buffer.from("s"));
  }
}

const mateu = createMateu([Docs], { baseUrl: "/shop" });

async function press(actionId: string): Promise<J> {
  const rq = { method: "POST", path: "/shop/mateu/v3/sync/docs", headers: { "content-type": "application/json" }, body: { serverSideType: typeName(Docs), route: "docs", actionId } };
  return JSON.parse((await mateu.handle(rq)).body as string);
}
const get = (url: string, method = "GET") => mateu.handle({ method, path: url, headers: {} });

describe("documents", () => {
  test("a small one travels in the answer; downloadFile too", async () => {
    expect((await press("small")).commands[0]).toMatchObject({ type: "DownloadFile", data: { filename: "a.pdf", mimeType: "application/pdf", disposition: "inline", print: false, base64Content: Buffer.from("small").toString("base64") } });
    expect((await press("plain")).commands[0].data).toMatchObject({ filename: "t.txt", base64Content: "dA==" });
  });

  test("a lazy one is fetched once from the mount's URL", async () => {
    const data = (await press("later")).commands[0].data;
    expect(data.base64Content).toBeUndefined();
    expect(data.url).toMatch(/^\/shop\/mateu\/v3\/documents\/[A-Za-z0-9_-]{43}$/);
    // a HEAD does not spend it
    expect((await get(data.url, "HEAD")).status).not.toBe(200);
    const first = await get(data.url);
    expect(Buffer.from(first.body as Uint8Array).toString()).toBe("a,b");
    expect(first.headers).toMatchObject({ "Content-Type": "text/csv", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    expect((await get(data.url)).status).toBe(404);
  });

  test("an active type is never inlined, and served sandboxed", async () => {
    const data = (await press("page")).commands[0].data;
    expect(data.base64Content).toBeUndefined();
    expect((await get(data.url)).headers["Content-Security-Policy"]).toBe("sandbox");
  });

  test("an action of others produces nothing", async () => {
    const answer = await press("secret");
    expect(JSON.stringify(answer)).not.toContain("DownloadFile");
  });

  test("tokens expire, the store is bounded, names and types cannot break a header", async () => {
    let now = 0;
    const store = new DocumentStore(10, () => now, 2);
    const url = () => toFileDownload(Document.lazy("x", "text/plain", () => Buffer.from("x")), "", store)["url"] as string;
    const token = () => url().split("/").pop()!;
    const [a, b, c] = [token(), token(), token()];
    expect((await serveDocument(a, () => {}, store)).status).toBe(404);
    expect((await serveDocument(b, () => {}, store)).status).toBe(200);
    now = 10_000;
    expect((await serveDocument(c, () => {}, store)).status).toBe(404);
    expect(contentDisposition("attachment", '../..\r\nä"b.pdf')).toBe("attachment; filename=\"_..____b.pdf\"; filename*=UTF-8''_..__%C3%A4%22b.pdf");
    expect(safeMediaType("text/html\r\nX: 1")).toBe("application/octet-stream");
  });
});
