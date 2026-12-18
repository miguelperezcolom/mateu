// The ways to sign in to a UI — the `auth` block of the mobile manifest and the
// `<meta name="mateu-auth">` of the served web page, which every client (web, phone, desktop)
// offers: one provider → straight to it, several → a sign-in chooser. The TypeScript twin of
// Java's SignInProviders, .NET's SignInProviders and Python's sign_in_providers: the same rules and
// the same JSON byte for byte, pinned by conformance/client/sign-in.json.
//
// Mateu OFFERS the sign-in; it never validates a token or a session — the host framework does.
//
// Where the providers come from, the first that names any wins (never merged):
//   1. the environment: MATEU_AUTH_PROVIDERS=acme,github (display order) with
//      MATEU_AUTH_PROVIDERS_<ID>_TYPE|LABEL|ICON|ISSUER|CLIENT_ID|SCOPES|AUDIENCE|URL|PLATFORMS|
//      CONTINUE_PARAM|TENANT (Java's mateu.auth.providers.<id>.<member>);
//   2. the providers given in code (`createMateu(..., { signIn: [...] })`);
//   3. the single provider of before (MATEU_MOBILE_OIDC_* / `@mobileApp({ oidcIssuer })`), as the
//      native-only provider `default`.
import { consoleLogger } from "./errors.js";

export const PROVIDERS = "mateu.auth.providers";
export const LOGIN_ON_START = "mateu.auth.login-on-start";
export const LOGOUT_URL = "mateu.auth.logout-url";
export const META_NAME = "mateu-auth";
export const DEFAULT_SCOPES = ["openid", "profile"];
export const ICONS = ["google", "microsoft", "apple", "github", "facebook", "x", "linkedin", "gitlab", "okta", "auth0", "keycloak", "key"];

const ALL_PLATFORMS = ["web", "mobile", "desktop"];
const WEB_ONLY = ["web"];
const NATIVE_ONLY = ["mobile", "desktop"];
const MICROSOFT_ISSUER = (tenant: string) => `https://login.microsoftonline.com/${tenant}/v2.0`;

type Preset = [type: string, label: string, icon: string, issuer: string | null, platforms: string[] | null];
const PRESETS: Record<string, Preset> = {
  // Google's web clients need a client secret: a public (PKCE) client is a native one
  google: ["oidc", "Google", "google", "https://accounts.google.com", NATIVE_ONLY],
  microsoft: ["oidc", "Microsoft", "microsoft", null, null],
  entra: ["oidc", "Microsoft Entra ID", "microsoft", null, null],
  keycloak: ["oidc", "Keycloak", "keycloak", null, null],
  okta: ["oidc", "Okta", "okta", null, null],
  auth0: ["oidc", "Auth0", "auth0", null, null],
  cognito: ["oidc", "Amazon Cognito", "key", null, null],
  zitadel: ["oidc", "Zitadel", "key", null, null],
  authentik: ["oidc", "Authentik", "key", null, null],
  apple: ["redirect", "Apple", "apple", null, null],
  github: ["redirect", "GitHub", "github", null, null],
  facebook: ["redirect", "Facebook", "facebook", null, null],
  x: ["redirect", "X", "x", null, null],
  linkedin: ["redirect", "LinkedIn", "linkedin", null, null],
  gitlab: ["redirect", "GitLab", "gitlab", null, null],
};

const ID = /^[A-Za-z0-9_-]+$/;
const HTTP_URL = /^https?:\/\/[^\s"'<>]+$/i;
const PATH_URL = /^\/(?!\/)[^\s"'<>]*$/;

/** A way to sign in, declared in code (Java's SignInProvider record). */
export interface SignInProvider {
  id: string;
  /** "oidc" | "redirect"; default: the preset's, else "redirect" with a url, else "oidc". */
  type?: string;
  label?: string;
  icon?: string;
  issuer?: string;
  clientId?: string;
  scopes?: string[];
  audience?: string;
  url?: string;
  platforms?: string[];
  continueParam?: boolean;
  tenant?: string;
}

/** What code declares: the providers and the two block-level members. */
export interface SignInSupplied {
  providers?: SignInProvider[];
  loginOnStart?: boolean;
  logoutUrl?: string;
}

/** What `@mobileApp` declares that the legacy provider reads. */
export interface LegacyDeclared {
  oidcIssuer?: string;
  oidcClientId?: string;
  scopes?: string[];
}

export type Settings = (key: string) => string | undefined;
export type Warn = (message: string) => void;

let configured: SignInSupplied = {};
const warned = new Set<string>();

/** What the app declares in code (process-wide, like the other ports). */
export function configureSignIn(supplied: SignInSupplied | undefined): void {
  configured = supplied ?? {};
}

/** Java's MateuSettings.envName: upper-cased, '.' and '-' as '_'. */
export function envName(key: string): string {
  return key.toUpperCase().replace(/[.-]/g, "_");
}

export const envSettings: Settings = (key) => process.env[envName(key)];

function blank(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text || undefined;
}

function split(value: string | undefined): string[] {
  if (value === undefined) return [];
  const out: string[] = [];
  for (const part of value.split(/[,\s]+/)) if (part && !out.includes(part)) out.push(part);
  return out;
}

const usableUrl = (url: string) => PATH_URL.test(url) || HTTP_URL.test(url);

/** `acme-sso` → `Acme sso`. */
export function humanizeId(id: string): string {
  const spaced = id.replace(/[-_]+/g, " ").trim();
  return spaced ? spaced[0]!.toUpperCase() + spaced.slice(1) : id;
}

function warnOnce(message: string): void {
  if (warned.size < 256 && !warned.has(message)) {
    warned.add(message);
    consoleLogger.warn(message);
  }
}

interface Input {
  id?: string;
  type?: string;
  label?: string;
  icon?: string;
  issuer?: string;
  clientId?: string;
  scopes?: string[];
  audience?: string;
  url?: string;
  platforms?: string[];
  continueParam?: boolean;
  tenant?: string;
  /** bff only: read from the server's settings, never written to the wire. */
  clientSecret?: string;
}

/** Where the bff endpoints live, under the app's public base (bffAuth.ts). */
export const BFF_PATH = "/mateu/auth/bff";

/** A bff provider as the server needs it (bffAuth.ts): the confidential client. Never serialised. */
export interface BffProvider {
  id: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  audience?: string;
}

function fromSettings(id: string, settings: Settings): Input {
  const s = (name: string) => blank(settings(`${PROVIDERS}.${id}.${name}`));
  const scopes = s("scopes");
  const platforms = s("platforms");
  const continueParam = s("continue-param");
  return {
    id,
    type: s("type"),
    label: s("label"),
    icon: s("icon"),
    issuer: s("issuer"),
    clientId: s("client-id"),
    scopes: scopes === undefined ? undefined : split(scopes),
    audience: s("audience"),
    url: s("url"),
    platforms: platforms === undefined ? undefined : split(platforms),
    continueParam: continueParam === undefined ? undefined : continueParam.toLowerCase() !== "false",
    tenant: s("tenant"),
    clientSecret: s("client-secret"),
  };
}

function fromCode(p: SignInProvider): Input {
  return {
    ...p,
    id: blank(p.id),
    type: blank(p.type),
    scopes: p.scopes === undefined || p.scopes === null ? undefined : [...p.scopes],
    platforms: p.platforms === undefined || p.platforms === null ? undefined : p.platforms.map(String),
  };
}

function legacy(settings: Settings, declared: LegacyDeclared | undefined): Input | undefined {
  const d = declared ?? {};
  const issuer = blank(settings("mateu.mobile.oidc.issuer")) ?? blank(d.oidcIssuer);
  const clientId = blank(settings("mateu.mobile.oidc.client-id")) ?? blank(d.oidcClientId);
  if (issuer === undefined || clientId === undefined) return undefined;
  let scopes = split(settings("mateu.mobile.oidc.scopes"));
  if (!scopes.length) {
    scopes = [];
    for (const scope of d.scopes ?? []) for (const s of split(scope)) if (!scopes.includes(s)) scopes.push(s);
  }
  // native only, as it always was: its client id is the phone/desktop app's
  return { id: "default", type: "oidc", label: "Sign in", icon: "key", issuer, clientId, scopes, platforms: [...NATIVE_ONLY] };
}

function iconOf(given: string | undefined, preset: Preset | undefined, id: string, warn: Warn): string {
  const icon = blank(given);
  if (icon !== undefined) {
    const lower = icon.toLowerCase();
    if (ICONS.includes(lower)) return lower;
    warn(`Sign-in provider '${id}': icon '${icon}' is not one of ${ICONS.join("|")}; 'key' is shown.`);
    return "key";
  }
  return preset ? preset[2] : "key";
}

function platformsOf(given: string[] | undefined, id: string, warn: Warn): string[] | undefined {
  if (given === undefined) return undefined;
  const named = new Set<string>();
  for (const raw of given) {
    const p = blank(raw);
    if (p === undefined) continue;
    const lower = p.toLowerCase();
    if (ALL_PLATFORMS.includes(lower)) named.add(lower);
    else warn(`Sign-in provider '${id}': platform '${p}' is not web, mobile or desktop.`);
  }
  const ordered = ALL_PLATFORMS.filter((p) => named.has(p));
  return ordered.length ? ordered : undefined;
}

type Provider = Record<string, unknown>;

function issuerOf(i: Input, preset: Preset | undefined): string | undefined {
  let issuer = blank(i.issuer);
  const lowerId = i.id!.toLowerCase();
  if (issuer === undefined && preset) {
    issuer = preset[3] ?? undefined;
    const tenant = blank(i.tenant);
    if (lowerId === "microsoft") issuer = MICROSOFT_ISSUER(tenant ?? "common");
    else if (lowerId === "entra" && tenant !== undefined) issuer = MICROSOFT_ISSUER(tenant);
  }
  return issuer;
}

function resolve(i: Input, warn: Warn): Provider | undefined {
  const id = i.id!;
  const lowerId = id.toLowerCase();
  const preset = Object.prototype.hasOwnProperty.call(PRESETS, lowerId) ? PRESETS[lowerId] : undefined;
  let url = blank(i.url);
  let type = blank(i.type) ?? (preset ? preset[0] : url !== undefined ? "redirect" : "oidc");
  type = type.toLowerCase();
  const key = `${PROVIDERS}.${id}`;
  if (type !== "oidc" && type !== "redirect" && type !== "bff") {
    warn(`Sign-in provider '${id}' is skipped: its type '${type}' is not oidc, redirect or bff (${key}.type).`);
    return undefined;
  }
  const p: Provider = { id, type };
  p["label"] = blank(i.label) ?? (preset ? preset[1] : humanizeId(id));
  p["icon"] = iconOf(i.icon, preset, id, warn);
  const platforms = platformsOf(i.platforms, id, warn);
  if (type === "bff") {
    // Mateu's own server is the OIDC client: the wire names only where the browser goes
    const issuer = issuerOf(i, preset);
    if (issuer === undefined || blank(i.clientId) === undefined || blank(i.clientSecret) === undefined) {
      warn(
        `Sign-in provider '${id}' is skipped: a bff provider needs an issuer, a client id and a client secret (${key}.issuer, ${key}.client-id, ${key}.client-secret — the secret in the server's settings only).`,
      );
      return undefined;
    }
    if (!HTTP_URL.test(issuer)) {
      warn(`Sign-in provider '${id}' is skipped: its issuer must be an http(s) URL (${key}.issuer).`);
      return undefined;
    }
    if (url !== undefined && !PATH_URL.test(url)) {
      warn(`Sign-in provider '${id}' is skipped: a bff url must be a path of this site (${key}.url).`);
      return undefined;
    }
    p["url"] = url ?? `${BFF_PATH}/${id}/login`;
    p["platforms"] = [...WEB_ONLY];
    return p;
  }
  if (type === "oidc") {
    const issuer = issuerOf(i, preset);
    const clientId = blank(i.clientId);
    if (issuer === undefined || clientId === undefined) {
      warn(`Sign-in provider '${id}' is skipped: an oidc provider needs an issuer and a client id (${key}.issuer, ${key}.client-id).`);
      return undefined;
    }
    if (!HTTP_URL.test(issuer)) {
      warn(`Sign-in provider '${id}' is skipped: its issuer must be an http(s) URL (${key}.issuer).`);
      return undefined;
    }
    p["issuer"] = issuer;
    p["clientId"] = clientId;
    const scopes: string[] = [];
    for (const scope of i.scopes ?? []) for (const s of split(scope)) if (!scopes.includes(s)) scopes.push(s);
    p["scopes"] = scopes.length ? scopes : [...DEFAULT_SCOPES];
    const audience = blank(i.audience);
    if (audience !== undefined) p["audience"] = audience;
    p["platforms"] = platforms ?? (preset && preset[4] ? [...preset[4]] : [...ALL_PLATFORMS]);
  } else {
    if (url === undefined && preset) url = `/oauth2/authorization/${id}`;
    if (url === undefined || !usableUrl(url)) {
      warn(`Sign-in provider '${id}' is skipped: a redirect provider needs a url, a path of this site or an http(s) URL (${key}.url).`);
      return undefined;
    }
    p["url"] = url;
    if (i.continueParam === false) p["continueParam"] = false;
    p["platforms"] = platforms ?? [...WEB_ONLY];
  }
  return p;
}

function inputs(settings: Settings, supplied: SignInSupplied, declared: LegacyDeclared | undefined): Input[] {
  const ids = split(settings(PROVIDERS));
  if (ids.length) return ids.map((id) => fromSettings(id, settings));
  if (supplied.providers?.length) {
    // a secret never lives in code: a bff provider declared in code reads it from the settings
    return supplied.providers.map(fromCode).map((i) =>
      i.id === undefined ? i : { ...i, clientSecret: blank(settings(`${PROVIDERS}.${i.id}.client-secret`)) },
    );
  }
  const l = legacy(settings, declared);
  return l ? [l] : [];
}

/** The bff provider `id` the server runs, or undefined when there is no usable one. */
export function bffProvider(id: string, settings: Settings = envSettings, supplied: SignInSupplied = configured): BffProvider | undefined {
  for (const i of inputs(settings, supplied, undefined)) {
    if (i.id !== id) continue;
    const wire = resolve(i, () => {});
    if (!wire || wire["type"] !== "bff") return undefined;
    const lowerId = id.toLowerCase();
    const preset = Object.prototype.hasOwnProperty.call(PRESETS, lowerId) ? PRESETS[lowerId] : undefined;
    const scopes: string[] = [];
    for (const scope of i.scopes ?? []) for (const s of split(scope)) if (!scopes.includes(s)) scopes.push(s);
    const audience = blank(i.audience);
    return {
      id,
      issuer: issuerOf(i, preset)!,
      clientId: blank(i.clientId)!,
      clientSecret: blank(i.clientSecret)!,
      scopes: scopes.length ? scopes : [...DEFAULT_SCOPES],
      ...(audience !== undefined ? { audience } : {}),
    };
  }
  return undefined;
}

export function providers(settings: Settings, supplied: SignInSupplied, declared: LegacyDeclared | undefined, warn: Warn): Provider[] {
  const out: Provider[] = [];
  const seen = new Set<string>();
  for (const i of inputs(settings, supplied, declared)) {
    if (i.id === undefined || !ID.test(i.id)) {
      warn(`Sign-in provider '${i.id === undefined ? "None" : i.id}' is skipped: an id is letters, digits, '-' and '_' only.`);
      continue;
    }
    if (seen.has(i.id)) {
      warn(`Sign-in provider '${i.id}' is declared twice: the first one wins.`);
      continue;
    }
    seen.add(i.id);
    const resolved = resolve(i, warn);
    if (resolved) out.push(resolved);
  }
  return out;
}

function loginOnStart(settings: Settings, supplied: SignInSupplied, warn: Warn): boolean {
  const setting = blank(settings(LOGIN_ON_START));
  if (setting !== undefined) {
    if (setting.toLowerCase() === "true") return true;
    if (setting.toLowerCase() === "false") return false;
    warn(`Sign-in: ${LOGIN_ON_START} is neither true nor false; it stays true.`);
  }
  return supplied.loginOnStart === undefined || supplied.loginOnStart === null || Boolean(supplied.loginOnStart);
}

/** The `auth` block (wire order, absent members omitted), or undefined when there is no provider. */
export function authBlock(
  settings: Settings = envSettings,
  supplied: SignInSupplied = configured,
  declared?: LegacyDeclared,
  warn: Warn = warnOnce,
): Record<string, unknown> | undefined {
  const found = providers(settings, supplied, declared, warn);
  if (!found.length) return undefined;
  const auth: Record<string, unknown> = {};
  const first = found.find((p) => p["type"] === "oidc" && (p["platforms"] as string[]).includes("mobile"));
  if (first) {
    auth["type"] = "oidc";
    auth["issuer"] = first["issuer"];
    auth["clientId"] = first["clientId"];
    auth["scopes"] = first["scopes"];
    if (first["audience"] !== undefined) auth["audience"] = first["audience"];
  }
  auth["loginOnStart"] = loginOnStart(settings, supplied, warn);
  auth["providers"] = found;
  const logoutUrl = blank(settings(LOGOUT_URL)) ?? blank(supplied.logoutUrl);
  if (logoutUrl !== undefined) {
    if (usableUrl(logoutUrl)) auth["logoutUrl"] = logoutUrl;
    else warn(`Sign-in: ${LOGOUT_URL} is ignored: it must be a path of this site or an http(s) URL.`);
  }
  return auth;
}

/** What the WEB clients get: only the providers offered on the web; undefined when none. */
export function webBlock(auth: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!auth) return undefined;
  const web = (auth["providers"] as Provider[]).filter((p) => (p["platforms"] as string[]).includes("web"));
  if (!web.length) return undefined;
  const block: Record<string, unknown> = { loginOnStart: auth["loginOnStart"], providers: web };
  if (auth["logoutUrl"] !== undefined) block["logoutUrl"] = auth["logoutUrl"];
  return block;
}

export function htmlEscape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The `<meta name="mateu-auth">` tag for `auth`, or undefined when no web provider. */
export function signInMeta(auth: Record<string, unknown> | undefined): string | undefined {
  const web = webBlock(auth);
  return web ? `<meta name="${META_NAME}" content="${htmlEscape(JSON.stringify(web))}">` : undefined;
}

/** `html` with the `<meta name="mateu-auth">` before `</head>`, when any. */
export function withSignInMeta(html: string, declared?: LegacyDeclared): string {
  if (!html || !html.includes("</head>") || html.includes(`name="${META_NAME}"`)) return html;
  const tag = signInMeta(authBlock(envSettings, configured, declared));
  return tag ? html.replace("</head>", tag + "</head>") : html;
}

/** Resolves the declared providers once, so an unusable one is reported when the app starts. */
export function warnSignInOnStartup(): void {
  try {
    authBlock();
  } catch (e) {
    consoleLogger.warn(`Sign-in providers could not be read: ${String(e)}`);
  }
}
