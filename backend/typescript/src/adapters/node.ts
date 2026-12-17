// Node's own http server: `createServer(createMateuRequestListener(mateu)).listen(8080)`.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isStreamedBody, isUploadPath, type MateuHttp, type MateuHttpRequest, type MateuHttpResponse } from "../http/server.js";
import type { AdapterOptions } from "./common.js";

export type { AdapterOptions, IdentityResolver } from "./common.js";

export async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks);
}

export async function writeResponse(res: ServerResponse, out: MateuHttpResponse): Promise<void> {
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  if (out.setCookies?.length) res.setHeader("Set-Cookie", out.setCookies);
  // the body is never sniffed into another type than the one Mateu declared (JSON, SSE, its own page)
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!isStreamedBody(out.body)) {
    res.end(out.body);
    return;
  }
  await writeStream(res, out.body);
}

/** Writes a streamed body event by event; the client going away ends it (its iterator's return()). */
export async function writeStream(res: ServerResponse, body: AsyncIterable<string>): Promise<void> {
  const it = body[Symbol.asyncIterator]();
  let closed = false;
  res.once("close", () => {
    if (res.writableFinished) return;
    closed = true;
    void it.return?.();
  });
  res.flushHeaders();
  try {
    for (;;) {
      const n = await it.next();
      if (n.done || closed) break;
      res.write(n.value);
    }
  } finally {
    if (!closed) {
      await it.return?.();
      res.end();
    }
  }
}

export function toMateuRequest(req: IncomingMessage, body: Buffer | string | object | undefined): MateuHttpRequest {
  return { method: req.method ?? "GET", path: req.url ?? "/", headers: req.headers, body: body as MateuHttpRequest["body"], remoteAddress: req.socket?.remoteAddress ?? null };
}

/** A `(req, res)` listener for node:http answering everything Mateu serves (404 otherwise, unless `next`). */
export function createMateuRequestListener(mateu: MateuHttp, options: AdapterOptions<IncomingMessage> = {}) {
  return async (req: IncomingMessage, res: ServerResponse, next?: () => void): Promise<void> => {
    try {
      // an upload's bytes are streamed into the store, never read whole first
      const body = req.method === "POST" ? (isUploadPath(req.url) ? req : await readBody(req)) : undefined;
      const rq = toMateuRequest(req, body);
      rq.principal = options.identity ? ((await options.identity(req)) ?? null) : null;
      const out = await mateu.handle(rq);
      if (out.status === 404 && next) return next();
      await writeResponse(res, out);
    } catch (error) {
      res.statusCode = 500;
      res.end();
      mateu.logger.error("Unexpected failure answering a request", error);
    }
  };
}

/** A node:http server serving the app (call `.listen(port)`). */
export function mateuNodeServer(mateu: MateuHttp, options: AdapterOptions<IncomingMessage> = {}): Server {
  const listener = createMateuRequestListener(mateu, options);
  return createServer((req, res) => void listener(req, res));
}
