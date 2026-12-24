// Proxy-mode REST calls (`__restfetch__`, `_appsource`): the server makes a call the page declares
// with `proxy: true`, so a `${secret.X}` never reaches the browser (Java's RestProxyCalls, .NET
// RestProxy, Python sync_handler/proxy). A failed call answers `_restfetchError {status, message}`
// — an empty `_restfetch` would read as success, and the renderer toasted "Saved" over a write that
// never happened.
import type { Json } from "../dtos/build.js";
import { increment } from "./sync.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import { trimTrailingSlashes } from "./paths.js";
import type { RestDataSource } from "./restSources.js";
import { refuseUnreadable } from "./unreadable.js";
import { interpolateText, interpolateUrl, resolveExpression, secretEnvName, templateText, type SecretResolver } from "./urlTemplate.js";

export class ProxyError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

export interface ProxyOptions {
  /** This server's origin, for a RELATIVE url (else MATEU_SELF_BASE_URL); never a request header. */
  selfBaseUrl?: string | null;
  /** Secrets before the MATEU_SECRET_<KEY> environment variables. */
  secrets?: SecretResolver;
  timeoutMillis?: number;
  /** The `route` scope (`${route.x}`). */
  route?: Record<string, unknown>;
}

const SERVICE_MESSAGE_MAX = 300;

function clipped(text: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > SERVICE_MESSAGE_MAX ? clean.slice(0, SERVICE_MESSAGE_MAX - 1) + "…" : clean;
}

/** What an error body says, for a person: `message`, `detail`, `error` or `title`; else short plain text. */
export function serviceMessageOf(body: string | undefined): string | undefined {
  const text = (body ?? "").trim();
  if (!text) return undefined;
  if (text.startsWith("{")) {
    let obj: unknown;
    try {
      obj = JSON.parse(text);
    } catch {
      return undefined;
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
    for (const key of ["message", "detail", "error", "title"]) {
      const v = (obj as Json)[key];
      if (typeof v === "string" && v.trim()) return clipped(v);
      if (v && typeof v === "object" && typeof (v as Json)["message"] === "string" && ((v as Json)["message"] as string).trim()) return clipped((v as Json)["message"] as string);
    }
    return undefined;
  }
  if (text.startsWith("<") || text.startsWith("[") || text.length > SERVICE_MESSAGE_MAX) return undefined;
  return clipped(text);
}

const FIELD_CONTAINERS = ["errors", "invalid-params", "invalidParams", "fieldErrors", "violations", "detail"];
const FIELD_KEYS = ["field", "name", "property", "propertyPath", "param", "pointer", "path", "loc"];
const FIELD_MESSAGE_KEYS = ["message", "reason", "detail", "msg", "defaultMessage", "title"];
const LOC_ROOTS = new Set(["body", "query", "path", "header", "cookie"]);

function normalizedFieldName(raw: string): string | undefined {
  let s = raw.trim();
  if (s.startsWith("#")) s = s.slice(1);
  if (s.startsWith("/")) s = s.slice(1).split("/").join(".");
  else if (s.startsWith("$.")) s = s.slice(2);
  else if (s === "$") s = "";
  return s.trim() ? s : undefined;
}

/** The fields a failed call's error body names (field → its first message). */
export function serviceFieldErrorsOf(body: string | undefined): Record<string, string> | undefined {
  const text = (body ?? "").trim();
  if (!text.startsWith("{")) return undefined;
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
  for (const key of FIELD_CONTAINERS) {
    const value = (obj as Json)[key];
    if (value === undefined || value === null || (key === "detail" && !Array.isArray(value))) continue;
    const out: Record<string, string> = {};
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (Object.keys(out).length >= 50) break;
        if (!entry || typeof entry !== "object") continue;
        let field: string | undefined;
        for (const k of FIELD_KEYS) {
          const node = (entry as Json)[k];
          if (k === "loc" && Array.isArray(node)) {
            let parts = node.map(String);
            if (parts.length && LOC_ROOTS.has(parts[0]!)) parts = parts.slice(1);
            field = parts.length ? parts.join(".") : undefined;
          } else field = typeof node === "string" ? normalizedFieldName(node) : undefined;
          if (field) break;
        }
        let message: string | undefined;
        for (const k of FIELD_MESSAGE_KEYS) {
          const m = (entry as Json)[k];
          if (typeof m === "string") message = clipped(m);
          if (message) break;
        }
        if (field && message && !(field in out)) out[field] = message;
      }
    } else if (typeof value === "object") {
      for (const [k, v] of Object.entries(value as Json)) {
        if (Object.keys(out).length >= 50) break;
        let message: string | undefined;
        if (typeof v === "string") message = clipped(v);
        else if (Array.isArray(v)) for (const m of v) if (typeof m === "string" && (message = clipped(m))) break;
        const field = normalizedFieldName(k);
        if (field && message && !(field in out)) out[field] = message;
      }
    }
    if (Object.keys(out).length) return out;
  }
  return undefined;
}

/** A failed proxied call, as the answer the renderer reads. */
export function restfetchError(e: ProxyError, message?: string): Json {
  const suffix = e.status > 0 ? ` (HTTP ${e.status})` : "";
  const error: Json = { status: e.status, message: (message ?? "Request failed") + suffix };
  if (e.detail) error["detail"] = e.detail;
  if (e.fieldErrors) error["fieldErrors"] = e.fieldErrors;
  return increment({ appData: { _restfetchError: error } });
}

const ROUTING_PARAMETERS = new Set(["_sourceKind", "_sourceId", "_forEachSelectedRow"]);

/** The state a proxied call interpolates with: the component state, the action's parameters over it. */
export function callState(componentState: Json | undefined, parameters: Json | undefined): Json {
  const state: Json = { ...(componentState ?? {}) };
  for (const [k, v] of Object.entries(parameters ?? {})) if (!ROUTING_PARAMETERS.has(k)) state[k] = v;
  return state;
}

function declaresJson(headers: Record<string, string> | undefined): boolean {
  return Object.entries(headers ?? {}).some(([k, v]) => k.toLowerCase() === "content-type" && String(v).toLowerCase().includes("json"));
}

function saneBaseUrl(raw: string | null | undefined): string | undefined {
  const s = trimTrailingSlashes((raw ?? "").trim());
  return /^https?:\/\/[^/?#\s]+$/i.test(s) ? s : undefined;
}

export class RestProxy {
  constructor(readonly options: ProxyOptions = {}) {}

  private secret: SecretResolver = (key) => this.options.secrets?.(key) ?? process.env[secretEnvName(key)];

  private valueOf(expr: string, state: Json): string {
    return templateText(resolveExpression(expr, state, this.secret, this.options.route ?? {}));
  }

  /** Calls `source` with `state`; its JSON answer (an empty body is `{}`), or a ProxyError. */
  async fetch(source: RestDataSource, state: Json): Promise<unknown> {
    if (source.unreadable) refuseUnreadable(source.unreadable, console);
    if (source.stepUp) {
      throw new MateuForbiddenException(`Forbidden: the source '${source.ref}' declares stepUp, and the TypeScript backend cannot ask the user for that confirmation yet. Take stepUp out of its entry, or serve the page from another backend`);
    }
    const template = source.url || "?";
    let url: string;
    try {
      url = interpolateUrl(source.url ?? "", (expr) => this.valueOf(expr, state));
    } catch (e) {
      console.warn("[mateu]", `Proxy fetch refused for ${template}: ${(e as Error).message}`);
      throw new ProxyError(0, "refused url");
    }
    if (url.startsWith("/") && !url.startsWith("//")) {
      // a RELATIVE url is this app's own endpoint: the configured self base url, never a request header
      const own = saneBaseUrl(this.options.selfBaseUrl) ?? saneBaseUrl(process.env["MATEU_SELF_BASE_URL"]);
      if (!own) {
        console.warn("[mateu]", `Proxy fetch of ${template} needs this server's base url: set selfBaseUrl / MATEU_SELF_BASE_URL`);
        throw new ProxyError(0, "relative url without a self base url");
      }
      url = own + url;
    }
    if (!/^https?:\/\//i.test(url)) throw new ProxyError(0, "not an http(s) url");
    const method = (source.method || "GET").toUpperCase();
    const headers: Record<string, string> = { Accept: "application/json" };
    for (const [k, v] of Object.entries(source.headers ?? {})) headers[k] = interpolateText(v, (expr) => this.valueOf(expr, state));
    let body: string | undefined;
    if (!["GET", "HEAD"].includes(method) && source.body) {
      const escape = declaresJson(source.headers) ? (v: string) => JSON.stringify(v).slice(1, -1) : undefined;
      body = interpolateText(source.body, (expr) => this.valueOf(expr, state), escape);
    }
    let response: Response;
    try {
      // a 3xx is not followed: it would re-send every header — a secret included — wherever it points
      response = await fetch(url, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(this.options.timeoutMillis ?? 30_000) });
    } catch (e) {
      console.warn("[mateu]", `Proxy fetch failed for ${template}: ${(e as Error).name}`);
      throw new ProxyError(0, (e as Error).name);
    }
    const text = await response.text().catch(() => "");
    if (response.status >= 300) {
      console.warn("[mateu]", `Proxy fetch failed for ${template}: HTTP ${response.status}`);
      throw new ProxyError(response.status, `HTTP ${response.status}`, serviceMessageOf(text), serviceFieldErrorsOf(text));
    }
    if (!text.trim()) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new ProxyError(0, "not JSON");
    }
  }

  /** The `__restfetch__` answer: `_restfetch` with the JSON, else `_restfetchError`. */
  async answer(source: RestDataSource, state: Json, fixed: Json = {}, forEachSelectedRow = false, pageSays: (state: Json) => Json = (s) => s): Promise<Json> {
    const merged = pageSays({ ...state, ...fixed });
    if (forEachSelectedRow) return this.forEachSelectedRow(source, merged, fixed, pageSays);
    try {
      return increment({ appData: { _restfetch: await this.fetch(source, merged) } });
    } catch (e) {
      if (e instanceof ProxyError) return restfetchError(e);
      throw e;
    }
  }

  /** Bulk: once per selected listing row, each row over the state (a route's fixed params, and what the
   *  page itself says, win). */
  private async forEachSelectedRow(source: RestDataSource, state: Json, fixed: Json, pageSays: (state: Json) => Json): Promise<Json> {
    const rows = Array.isArray(state["crud_selected_items"]) ? (state["crud_selected_items"] as unknown[]) : [];
    let failed = 0;
    let first: ProxyError | undefined;
    for (const row of rows) {
      const rowState = pageSays({ ...state, ...(row && typeof row === "object" ? (row as Json) : {}), ...fixed });
      try {
        await this.fetch(source, rowState);
      } catch (e) {
        if (!(e instanceof ProxyError)) throw e;
        failed++;
        first = first ?? e;
      }
    }
    if (first) {
      const suffix = first.status > 0 ? ` (HTTP ${first.status})` : "";
      const error: Json = { status: first.status, message: `${failed} of ${rows.length} failed${suffix}` };
      if (first.detail) error["detail"] = first.detail;
      if (first.fieldErrors) error["fieldErrors"] = first.fieldErrors;
      return increment({ appData: { _restfetchError: error } });
    }
    return increment({ appData: { _restfetch: {} } });
  }
}
