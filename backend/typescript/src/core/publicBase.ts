// The PUBLIC base path of the app — the TypeScript twin of Java's PublicBase, .NET's and Python's:
// the path in front of everything it serves as the BROWSER sees it, "" at the root of a host,
// "/crm" behind a reverse proxy that serves the app at /crm/ and strips the prefix.
//
// It is the explicit prefix (option `publicBasePath`, else MATEU_PUBLIC_BASE_PATH; Java's
// mateu.public-base-path), else `X-Forwarded-Prefix` ONLY when trusted (option
// `forwardedPrefixTrusted`, else MATEU_FORWARDED_PREFIX_TRUSTED=true) — the header comes from the
// client unless a proxy overwrites it.
//
// Only the served page needs it (its assets, its `<mateu-ui baseUrl>`, the PWA links); every
// endpoint answers the path it receives. A value that is not a plain path is ignored: it lands in
// markup.
export const PUBLIC_BASE_ENV = "MATEU_PUBLIC_BASE_PATH";
export const FORWARDED_PREFIX_TRUSTED_ENV = "MATEU_FORWARDED_PREFIX_TRUSTED";
export const FORWARDED_PREFIX_HEADER = "x-forwarded-prefix";

const PLAIN_PATH = /^(\/[A-Za-z0-9._~-]+)+$/;

/** `value` as a base path ("" or "/a/b"), "" when blank, "/" or not a plain path. */
export function normalizePublicBase(value: string | undefined | null): string {
  if (value === undefined || value === null) return "";
  let v = value.trim();
  if (v.includes(",")) v = v.split(",", 1)[0]!.trim(); // chained proxies: the first is the client's
  let end = v.length;
  while (end > 0 && v[end - 1] === "/") end--;
  v = v.slice(0, end);
  if (!v) return "";
  if (!v.startsWith("/")) v = "/" + v;
  return PLAIN_PATH.test(v) ? v : "";
}

/** Whether X-Forwarded-Prefix is honoured. */
export function trustsForwardedPrefix(option?: boolean): boolean {
  if (option !== undefined) return option;
  return (process.env[FORWARDED_PREFIX_TRUSTED_ENV] ?? "").trim().toLowerCase() === "true";
}

/** The public base of a request: the configured prefix (else the env), else a trusted forwarded one. */
export function publicBaseOf(configured: string | undefined, forwardedPrefix: string | undefined, trusted: boolean): string {
  const explicit = configured !== undefined && configured.trim() ? configured : process.env[PUBLIC_BASE_ENV];
  const fromSetting = normalizePublicBase(explicit);
  if (fromSetting) return fromSetting;
  return trusted ? normalizePublicBase(forwardedPrefix) : "";
}

const ROOT_RELATIVE_ATTR = /(\s(?:src|href|data-src)\s*=\s*)(["'])\/(?!\/)/gi;
const VB_BASE_URL = /(\bBASE_URL\s*:\s*)(["'])\/(?!\/)/g;

/** `html` with its root-relative URLs (src, href, data-src, a Redwood `<base href="/">` and BASE_URL) under `base`. */
export function rewriteUnderPublicBase(html: string, base: string | undefined): string {
  const b = normalizePublicBase(base);
  if (!b) return html;
  return html.replace(ROOT_RELATIVE_ATTR, (_m, a: string, q: string) => `${a}${q}${b}/`).replace(VB_BASE_URL, (_m, a: string, q: string) => `${a}${q}${b}/`);
}
