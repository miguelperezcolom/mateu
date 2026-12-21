// Web-standard handler: `(Request) => Promise<Response>` — Hono, Bun, Deno, workers, Next route handlers.
import { isStreamedBody, isUploadPath, type MateuHttp, type MateuHttpResponse } from "../http/server.js";

/** A streamed body as a web ReadableStream; cancelling it (the client went away) ends the iterator. */
export function toReadableStream(body: AsyncIterable<string>): ReadableStream<Uint8Array> {
  const it = body[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const n = await it.next();
      if (n.done) controller.close();
      else controller.enqueue(encoder.encode(n.value));
    },
    async cancel() {
      await it.return?.();
    },
  });
}
import type { AdapterOptions } from "./common.js";

export function mateuFetchHandler(mateu: MateuHttp, options: AdapterOptions<Request> = {}) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const headers: Record<string, string> = {};
    request.headers.forEach((v, k) => (headers[k] = v));
    // an upload's bytes are streamed into the store, never read whole first
    const body = request.method === "POST" ? (isUploadPath(url.pathname) && request.body ? (request.body as unknown as AsyncIterable<Uint8Array>) : new Uint8Array(await request.arrayBuffer())) : undefined;
    const out = await mateu.handle({
      method: request.method,
      path: url.pathname + url.search,
      headers,
      body,
      principal: options.identity ? ((await options.identity(request)) ?? null) : null,
    });
    const responseHeaders = new Headers(out.headers);
    for (const c of out.setCookies ?? []) responseHeaders.append("Set-Cookie", c);
    return new Response(responseBodyOf(out), { status: out.status, headers: responseHeaders });
  };
}

function responseBodyOf(out: MateuHttpResponse): BodyInit | null {
  if (out.status === 204 || out.status === 304) return null;
  if (isStreamedBody(out.body)) return toReadableStream(out.body);
  return typeof out.body === "string" ? out.body : Buffer.from(out.body);
}
