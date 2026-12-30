// Fastify: `await app.register(mateuFastify(mateu, { identity: (req) => req.user }))`.
import { Readable } from "node:stream";
import { isStreamedBody, type MateuHttp } from "../http/server.js";
import type { AdapterOptions } from "./common.js";

interface FastifyLikeRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  ip?: string;
}
interface FastifyLikeReply {
  code(status: number): FastifyLikeReply;
  headers(h: Record<string, string>): FastifyLikeReply;
  send(body?: unknown): unknown;
}
interface FastifyLike {
  addContentTypeParser(type: string | RegExp | string[], opts: { parseAs: "buffer" }, fn: (req: unknown, body: Buffer, done: (err: Error | null, body?: unknown) => void) => void): void;
  hasContentTypeParser?(type: string): boolean;
  route(opts: { method: string[]; url: string; handler: (req: FastifyLikeRequest, reply: FastifyLikeReply) => Promise<unknown> }): void;
}

/** A Fastify plugin serving everything Mateu answers under the app's routes. */
export function mateuFastify(mateu: MateuHttp, options: AdapterOptions<FastifyLikeRequest> = {}) {
  const plugin = async (app: FastifyLike): Promise<void> => {
    // the raw bytes: Mateu itself checks the content type (415) and parses the JSON
    app.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    try {
      app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    } catch {
      // already registered by the app (inside this encapsulated plugin it is replaced)
    }
    const handler = async (req: FastifyLikeRequest, reply: FastifyLikeReply) => {
      const out = await mateu.handle({
        method: req.method,
        path: req.url,
        headers: req.headers,
        body: (req.body ?? undefined) as Buffer | undefined,
        remoteAddress: req.ip ?? null,
        principal: options.identity ? ((await options.identity(req)) ?? null) : null,
      });
      let body: Readable | string | Buffer;
      if (isStreamedBody(out.body)) body = Readable.from(out.body, { objectMode: false });
      else body = typeof out.body === "string" ? out.body : Buffer.from(out.body);
      const headers: Record<string, string | string[]> = { ...out.headers };
      if (out.setCookies?.length) headers["set-cookie"] = out.setCookies;
      return reply.code(out.status).headers(headers as Record<string, string>).send(body);
    };
    const base = mateu.baseUrl;
    app.route({ method: ["POST", "OPTIONS"], url: `${base}/mateu/v3/*`, handler });
    if (mateu.mcp) app.route({ method: ["POST", "OPTIONS"], url: `${base}/mateu/mcp`, handler });
    if (mateu.dev) app.route({ method: ["POST"], url: `${base}/mateu/dev/reload`, handler });
    // the bff sign-in's refresh and logout (its GETs reach the catch-all below)
    app.route({ method: ["POST"], url: "/mateu/auth/bff/*", handler });
    app.route({ method: ["GET", "HEAD"], url: "/*", handler });
    if (base) app.route({ method: ["GET", "HEAD"], url: base, handler });
  };
  // break Fastify's encapsulation for the routes (like fastify-plugin), so they live on the app
  (plugin as unknown as Record<symbol, boolean>)[Symbol.for("skip-override")] = true;
  return plugin;
}
