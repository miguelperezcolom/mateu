// URL templates with their values percent-encoded by POSITION — the server leg of a REST source
// (Java's TemplateInterpolator.interpolateUrl, .NET UrlTemplate, Python url_template). A value is
// DATA and must never change the shape of the request: in the ORIGIN only configuration
// (`${secret.X}`) may land, raw; in the PATH a value is a segment (`/` → `%2F`) and a dot segment
// is refused; after a literal `?`/`#` it is a query component. The `${…}` expressions are
// evaluated by the browser's own sandboxed evaluator (expression.ts, a copy of libs/mateu's), so a
// source flipped to `proxy: true` sends what it sent from the browser.
import { evaluate } from "./expression.js";

/** The only environment variables a `${secret.X}` may fall back to. */
export const SECRET_ENV_PREFIX = "MATEU_SECRET_";

export function secretEnvName(key: string): string {
  return key.startsWith(SECRET_ENV_PREFIX) ? key : SECRET_ENV_PREFIX + key;
}

/** Everything but the RFC 3986 unreserved characters, UTF-8, upper-case hex. */
export function urlEncode(value: string): string {
  return encodeURIComponent(value ?? "").replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

const ENCODE_CALL = "encodeURIComponent";

/** The argument of an expression that is exactly ONE `encodeURIComponent(…)` call, else undefined. */
export function encodeCallArgument(expr: string): string | undefined {
  const e = expr.trim();
  if (!e.startsWith(ENCODE_CALL)) return undefined;
  const rest = e.substring(ENCODE_CALL.length).trim();
  if (!rest.startsWith("(") || !rest.endsWith(")")) return undefined;
  let depth = 0;
  let quote = "";
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === "'" || c === '"' || c === "`") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") {
      depth--;
      if (depth === 0 && i !== rest.length - 1) return undefined;
    }
  }
  return depth === 0 ? rest.substring(1, rest.length - 1) : undefined;
}

function isMoney(v: unknown): v is { value: unknown; currency: unknown } {
  return !!v && typeof v === "object" && !Array.isArray(v) && "value" in v && "currency" in v;
}

/** A resolved value as the text that lands in a template (a money value as its amount). */
export function templateText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (isMoney(v)) return templateText(v.value);
  return String(v);
}

const PLAIN_STATE_PATH = /^state\.[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;
const PLAIN_ROUTE_PATH = /^route\.[A-Za-z_$][\w$]*$/;
const SECRET_REF = /^secret\.([A-Za-z0-9_.-]+)$/;
const SECRET_NAMES = /\bsecret\.([A-Za-z0-9_]+)/g;

function statePath(state: Record<string, unknown>, path: string): unknown {
  if (path in state) return state[path];
  let current: unknown = state;
  for (const part of path.split(".")) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part.trim()];
  }
  return current;
}

export type SecretResolver = (key: string) => string | undefined;

const warned = new Set<string>();

/** The value a `${…}` expression names (undefined when it names nothing or cannot be evaluated). */
export function resolveExpression(expr: string, state: Record<string, unknown>, secret: SecretResolver, route: Record<string, unknown> = {}): unknown {
  const e = expr.trim();
  if (PLAIN_STATE_PATH.test(e)) return statePath(state, e.slice(6));
  if (PLAIN_ROUTE_PATH.test(e)) return route[e.slice(6)];
  const secretRef = SECRET_REF.exec(e);
  if (secretRef) return secret(secretRef[1]!);
  const inner = encodeCallArgument(e);
  if (inner !== undefined) return urlEncode(templateText(resolveExpression(inner, state, secret, route)));
  const secrets: Record<string, unknown> = {};
  for (const m of e.matchAll(SECRET_NAMES)) secrets[m[1]!] = secret(m[1]!);
  try {
    return evaluate(e, { state, route, secret: secrets }, { cache: false });
  } catch (error) {
    if (error instanceof SyntaxError && warned.size < 1000 && !warned.has(e)) {
      warned.add(e);
      console.warn("[mateu] A source template the server cannot evaluate renders empty: ${%s}", e);
    }
    return undefined;
  }
}

function originEnd(t: string): number {
  const scheme = t.indexOf("://");
  const firstPlaceholder = t.indexOf("${");
  if (scheme >= 0 && (firstPlaceholder < 0 || scheme < firstPlaceholder)) {
    let i = scheme + 3;
    while (i < t.length) {
      if (t.startsWith("${", i)) {
        const close = t.indexOf("}", i);
        i = close < 0 ? t.length : close + 1;
        continue;
      }
      if ("/?#".includes(t[i]!)) return i;
      i++;
    }
    return t.length;
  }
  if (t.startsWith("${")) {
    const close = t.indexOf("}");
    return close < 0 ? t.length : close + 1;
  }
  return 0;
}

/**
 * The first placeholder in the ORIGIN of `template` that is not configuration (a `${secret.X}`) — a
 * value the client would choose the host with, which {@link interpolateUrl} refuses — or undefined.
 * The validator's `proxy_unsafe_template` (Java's UrlOrigin.clientChosen).
 */
export function clientChosenOrigin(template: string | null | undefined): string | undefined {
  if (!template || !template.includes("${")) return undefined;
  const origin = originEnd(template);
  for (const m of template.matchAll(/\$\{([^}]+)\}/g)) {
    if (m.index! >= origin) break;
    const expr = m[1]!.trim();
    const inner = encodeCallArgument(expr);
    if (!SECRET_REF.test((inner ?? expr).trim())) return expr;
  }
  return undefined;
}

/** Each `${expr}` of `template` resolved by `valueOf` (already text), encoded by position; throws when a value is refused. */
export function interpolateUrl(template: string | null | undefined, valueOf: (expr: string) => string): string {
  if (!template || !template.includes("${")) return template ?? "";
  const origin = originEnd(template);
  let written = ""; // the url as resolved so far
  let lastEnd = 0;
  const place = (m: string, raw: string, offset: number): string => {
    const expr = raw.trim();
    const inner = encodeCallArgument(expr);
    const value = valueOf(expr) ?? "";
    const configured = SECRET_REF.test((inner ?? expr).trim());
    written += template.slice(lastEnd, offset);
    lastEnd = offset + m.length;
    if (offset < origin) {
      if (!configured) throw new Error(`A client state value cannot choose the origin of a URL: ${template}`);
      return value;
    }
    // a configured base that names a host and no path (`${secret.HOST}${state.x}`,
    // `${secret.HOST}:${state.port}`): what follows it without a "/" is still the authority, and
    // path encoding keeps `.evil.example` whole — the client would pick the host
    if (!configured && authorityOpen(written)) throw new Error(`A client state value cannot choose the origin of a URL: ${template}`);
    const before = template.slice(0, offset).replace(/\$\{[^}]*\}/g, "");
    if (!before.includes("?") && !before.includes("#") && (value === "." || value === "..")) throw new Error(`A dot segment is not a valid path value: ${value}`);
    return inner !== undefined ? value : urlEncode(value);
  };
  return template.replace(/\$\{([^}]+)\}/g, (m, raw: string, offset: number) => {
    const placed = place(m, raw, offset);
    written += placed;
    return placed;
  });
}

/** Whether `resolved` — the url as written so far, placeholders substituted — is an absolute url
 *  still inside its authority: `scheme://host` with no `/`, `?` or `#` after it yet. */
function authorityOpen(resolved: string): boolean {
  const scheme = resolved.indexOf("://");
  return scheme >= 0 && !/[/?#]/.test(resolved.slice(scheme + 3));
}

/** Each `${expr}` of a header / body template resolved (`escape` applied to each VALUE). */
export function interpolateText(template: string | null | undefined, valueOf: (expr: string) => string, escape?: (v: string) => string): string {
  if (!template) return template ?? "";
  return template.replace(/\$\{([^}]+)\}/g, (_m, raw: string) => {
    const v = valueOf(raw.trim());
    return escape ? escape(v) : v;
  });
}
