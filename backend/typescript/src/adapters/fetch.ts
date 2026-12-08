// Web-standard handler: `(Request) => Promise<Response>` — Hono, Bun, Deno, workers, Next route handlers.
import type { MateuHttp } from "../http/server.js";
import type { AdapterOptions } from "./common.js";

export function mateuFetchHandler(mateu: MateuHttp, options: AdapterOptions<Request> = {}) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => (headers[k] = v));
    const body = request.method === "POST" ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const out = await mateu.handle({
      method: request.method,
      path: url.pathname + url.search,
      headers,
      body,
      principal: options.identity ? ((await options.identity(request)) ?? null) : null,
    });
    if (out.stream) return new Response(readableOf(out.stream), { status: out.status, headers: out.headers });
    const responseBody = out.status === 204 || out.status === 304 ? null : typeof out.body === "string" ? out.body : Buffer.from(out.body);
    return new Response(responseBody, { status: out.status, headers: out.headers });
  };
}

/** A web stream over a streamed answer; cancelling it (the client went away) ends the answer. */
export function readableOf(stream: AsyncIterable<string>): ReadableStream<Uint8Array> {
  const iterator = stream[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
