// The UI manifest the generic Mateu mobile app (and the desktop hub) reads
// (`GET <base>/mateu/v3/manifest`) — EXPERIMENTAL. Mirrors Java's MobileManifest, .NET's and
// Python's: the same members, order, fallbacks and settings, so the backends answer byte for byte
// the same JSON.
//
// Public and cacheable: what the app is called, its icon and colour, which wire it speaks and,
// optionally, where to sign in. Mateu never authenticates or validates tokens.
//
// Resolution, highest precedence first: the MATEU_MOBILE_* environment variables, then
// `@mobileApp({...})` on the app class, then the app itself (its `@app` title, logo / favicon,
// accent colour, humanized class name).
import { WIRE_VERSION as ENVELOPE_WIRE_VERSION } from "../dtos/wire.js";
import { classMarker } from "../uidl/meta.js";
import { humanize } from "./naming.js";
import { authBlock, envSettings, type SignInSupplied } from "./signInProviders.js";

export const MANIFEST_PATH = "/mateu/v3/manifest";
/** The wire version this server speaks: the value every response envelope carries. */
export const MANIFEST_WIRE_VERSION = ENVELOPE_WIRE_VERSION;
export const DEFAULT_MIN_APP_VERSION = "1.0.0";
export const MANIFEST_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Cache-Control": "public, max-age=300",
  "X-Content-Type-Options": "nosniff",
};

/** What `@mobileApp` declares (Java's @MobileApp, Python's @mobile_app). */
export interface MobileAppOptions {
  name?: string;
  shortName?: string;
  icon?: string;
  themeColor?: string;
  minAppVersion?: string;
  oidcIssuer?: string;
  oidcClientId?: string;
  scopes?: string[];
}

function setting(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || !value.trim() ? undefined : value.trim();
}

function blank(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text || undefined;
}

const RELEASE = /^\d+\.\d+(\.\d+)?([-.]?(alpha|beta|rc|a|b)\.?\d+)?$/;

/** The version when it names a release (`3.0.22`, `3.0.0-beta.33`), undefined for a dev build. */
export function releaseVersion(version: string | undefined): string | undefined {
  if (!version) return undefined;
  const v = version.trim();
  if (v.startsWith("0.")) return undefined;
  return RELEASE.test(v) ? v : undefined;
}

interface AppPresentation {
  title?: string;
  logo?: string;
  favicon?: string;
  accentColor?: string;
}

/** The manifest of `appType` (the `@app` class; undefined → a nameless "Mateu" app). */
export function mobileManifest(appType: Function | undefined, mateuVersion: string | undefined, supplied?: SignInSupplied): Record<string, unknown> {
  const declared: MobileAppOptions = (appType && classMarker<MobileAppOptions>(appType, "mobileApp")) || {};
  const app: AppPresentation = (appType && classMarker<AppPresentation>(appType, "app")) || {};
  const pick = (env: string, value: unknown) => setting(env) ?? blank(value);
  const name = pick("MATEU_MOBILE_NAME", declared.name) ?? blank(app.title) ?? (appType ? humanize(appType.name) : "Mateu");
  const out: Record<string, unknown> = { name, shortName: pick("MATEU_MOBILE_SHORT_NAME", declared.shortName) ?? name };
  const icon = pick("MATEU_MOBILE_ICON", declared.icon) ?? blank(app.logo) ?? blank(app.favicon);
  if (icon) out["icon"] = icon;
  const themeColor = pick("MATEU_MOBILE_THEME_COLOR", declared.themeColor) ?? blank(app.accentColor);
  if (themeColor) out["themeColor"] = themeColor;
  out["wireVersion"] = MANIFEST_WIRE_VERSION;
  out["minAppVersion"] = pick("MATEU_MOBILE_MIN_APP_VERSION", declared.minAppVersion) ?? DEFAULT_MIN_APP_VERSION;
  const release = releaseVersion(mateuVersion);
  if (release) out["mateuVersion"] = release;
  // the ways to sign in: its first oidc provider offered on mobile also fills auth.type/issuer/…
  const auth = supplied ? authBlock(envSettings, supplied, declared) : authBlock(envSettings, undefined, declared);
  if (auth) out["auth"] = auth;
  return out;
}

/** The compact JSON body. */
export function mobileManifestJson(appType: Function | undefined, mateuVersion: string | undefined, devEvents?: string): string {
  const manifest = mobileManifest(appType, mateuVersion);
  return JSON.stringify(devEvents ? { ...manifest, devEvents } : manifest);
}
