// Node's own http server: `createServer(createMateuRequestListener(mateu)).listen(8080)`.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { MateuHttp, MateuHttpRequest, MateuHttpResponse } from "../http/server.js";
import type { AdapterOptions } from "./common.js";

export type { AdapterOptions, IdentityResolver } from "./common.js";

export async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks);
}

export function writeResponse(res: ServerResponse, out: MateuHttpResponse): void | Promise<void> {
  res.statusCode = out.status;
  for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  if (out.stream) return pipeStream(res, out.stream);
  res.end(out.body);
}

/** Writes a streamed answer chunk by chunk; the client going away ends the stream (its `return()`). */
export async function pipeStream(res: ServerResponse, stream: AsyncIterable<string>): Promise<void> {
  res.flushHeaders?.();
  const iterator = stream[Symbol.asyncIterator]();
  let gone = false;
  res.on("close", () => {
    gone = true;
    void iterator.return?.();
  });
  try {
    for (;;) {
      const next = await iterator.next();
      if (next.done || gone) break;
      res.write(next.value);
    }
  } finally {
    if (!gone) res.end();
  }
}

export function toMateuRequest(req: IncomingMessage, body: Buffer | string | object | undefined): MateuHttpRequest {
  return { method: req.method ?? "GET", path: req.url ?? "/", headers: req.headers, body: body as MateuHttpRequest["body"], clientAddress: req.socket?.remoteAddress ?? null };
}

/** A `(req, res)` listener for node:http answering everything Mateu serves (404 otherwise, unless `next`). */
export function createMateuRequestListener(mateu: MateuHttp, options: AdapterOptions<IncomingMessage> = {}) {
  return async (req: IncomingMessage, res: ServerResponse, next?: () => void): Promise<void> => {
    try {
      const body = req.method === "POST" ? await readBody(req) : undefined;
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
