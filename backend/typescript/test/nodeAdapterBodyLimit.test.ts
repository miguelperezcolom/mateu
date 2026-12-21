// The Node adapter reads a request body whole only up to a limit. It read any body to its end,
// whatever its size: one request could hold as much memory as its sender cared to send. Above
// `maxBodyBytes` (default 30 000 000, the limit the .NET server runs under with Kestrel) the
// answer is 413 — a declared length is refused before a byte is read, an undeclared one as soon
// as it passes. An upload is streamed and held to its ticket's limit instead.
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { createMateuRequestListener, DEFAULT_MAX_BODY_BYTES } from "../src/adapters/node.js";
import { MateuHttp, ui } from "../src/index.js";

@ui("/body-limit")
class BodyLimitPage {
  name = "";
}

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function listen(maxBodyBytes?: number): Promise<number> {
  const mateu = new MateuHttp([BodyLimitPage], { logger: { error: () => {}, warn: () => {} } });
  server = createServer(createMateuRequestListener(mateu, maxBodyBytes === undefined ? {} : { maxBodyBytes }));
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  return (server!.address() as AddressInfo).port;
}

function post(port: number, body: string, chunked = false): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (!chunked) headers["content-length"] = String(Buffer.byteLength(body));
    const rq = request({ host: "127.0.0.1", port, path: "/mateu/v3/sync/body-limit", method: "POST", headers }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
    });
    rq.on("error", reject);
    rq.end(body);
  });
}

const page = (padding = 0) => JSON.stringify({ route: "/body-limit", actionId: "", componentState: { name: "x".repeat(padding) } });

test("a body within the limit is answered", async () => {
  const port = await listen(4096);
  expect((await post(port, page())).status).toBe(200);
});

test("a body declared past the limit is refused with 413", async () => {
  const port = await listen(4096);
  const answer = await post(port, page(8000));
  expect(answer.status).toBe(413);
  expect(JSON.parse(answer.body)).toEqual({ error: "Too large", message: "The request is too large." });
});

test("a body with no declared length is refused as soon as it passes the limit", async () => {
  const port = await listen(4096);
  expect((await post(port, page(8000), true)).status).toBe(413);
});

test("the default limit is the one the .NET server runs under", async () => {
  expect(DEFAULT_MAX_BODY_BYTES).toBe(30_000_000);
  const port = await listen();
  expect((await post(port, page(100_000))).status).toBe(200);
});
