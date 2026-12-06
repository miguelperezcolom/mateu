// Hono: `app.use("*", mateuHono(mateu, { identity: (c) => c.get("user") }))` — what Mateu does not
// answer goes on to the next handler.
import type { MateuHttp } from "../http/server.js";
import type { AdapterOptions } from "./common.js";
import { mateuFetchHandler } from "./fetch.js";

interface HonoContextLike {
  req: { raw: Request };
}

export function mateuHono<C extends HonoContextLike = HonoContextLike>(mateu: MateuHttp, options: AdapterOptions<C> = {}) {
  return async (c: C, next: () => Promise<void>): Promise<Response | void> => {
    const fetchHandler = mateuFetchHandler(mateu, { identity: options.identity ? () => options.identity!(c) : undefined });
    const response = await fetchHandler(c.req.raw);
    if (response.status === 404 && !(await response.clone().text())) return next();
    return response;
  };
}
