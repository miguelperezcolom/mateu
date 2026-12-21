// Node's own http server: `createServer(createMateuRequestListener(mateu)).listen(8080)`.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isStreamedBody, isUploadPath, type MateuHttp, type MateuHttpRequest, type MateuHttpResponse } from "../http/server.js";
import { DEFAULT_MAX_BODY_BYTES, type AdapterOptions } from "./common.js";

export type { AdapterOptions, IdentityResolver } from "./common.js";
export { DEFAULT_MAX_BODY_BYTES } from "./common.js";

/** A request body past the adapter's limit (`maxBodyBytes`). */
export class BodyTooLarge extends Error {
  constructor(readonly limit: number) {
    super(`The request body is larger than ${limit} bytes`);
  }
}

/** The whole body, read up to `limit` bytes: a declared length past it is refused before a byte is
 *  read, an undeclared one as soon as it passes — a body was read to its end whatever its size, so
 *  one request could hold as much memory as its sender cared to send. */
export async function readBody(req: IncomingMessage, limit: number = DEFAULT_MAX_BODY_BYTES): Promise<Buffer> {
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLarge(limit);
  const chunks: Buffer[] = [];
  let received = 0;
  for await (const chunk of req) {
    const bytes = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    received += bytes.length;
    if (received > limit) throw new BodyTooLarge(limit);
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

/** 413, and the connection closed: the rest of the body is not read. */
export function refuseTooLarge(res: ServerResponse): void {
  res.statusCode = 413;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Connection", "close");
  res.end(JSON.stringify({ error: "Too large", message: "The request is too large." }));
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
      const body = req.method === "POST" ? (isUploadPath(req.url) ? req : await readBody(req, options.maxBodyBytes)) : undefined;
      const rq = toMateuRequest(req, body);
      rq.principal = options.identity ? ((await options.identity(req)) ?? null) : null;
      const out = await mateu.handle(rq);
      if (out.status === 404 && next) return next();
      await writeResponse(res, out);
    } catch (error) {
      if (error instanceof BodyTooLarge) return refuseTooLarge(res);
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
