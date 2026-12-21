// Express: `app.use(mateuExpress(mateu, { identity: (req) => req.user }))`. Requests Mateu does
// not answer go on to the next handler.
import type { IncomingMessage, ServerResponse } from "node:http";
import { isUploadPath, type MateuHttp } from "../http/server.js";
import type { AdapterOptions } from "./common.js";
import { BodyTooLarge, readBody, refuseTooLarge, toMateuRequest, writeResponse } from "./node.js";

type ExpressRequest = IncomingMessage & { body?: unknown; originalUrl?: string };

export function mateuExpress(mateu: MateuHttp, options: AdapterOptions<ExpressRequest> = {}) {
  return async (req: ExpressRequest, res: ServerResponse, next: (err?: unknown) => void): Promise<void> => {
    try {
      let body: unknown = undefined;
      if (req.method === "POST") {
        // a body parser may have read it already (express.json()); else it is read here
        // an upload's bytes are streamed into the store, never read whole first
        body = req.readableEnded ? req.body : isUploadPath(req.originalUrl ?? req.url) ? req : await readBody(req, options.maxBodyBytes);
      }
      const rq = toMateuRequest(req, body as Buffer);
      rq.path = req.originalUrl ?? req.url ?? "/";
      rq.principal = options.identity ? ((await options.identity(req)) ?? null) : null;
      const out = await mateu.handle(rq);
      if (out.status === 404 && !out.body) return next();
      await writeResponse(res, out);
    } catch (error) {
      if (error instanceof BodyTooLarge) return refuseTooLarge(res);
      next(error);
    }
  };
}
