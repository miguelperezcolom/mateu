// Every Mateu UI as an installable Progressive Web App — the TypeScript twin of Java's Pwa,
// .NET's and Python's: the same files, the same manifest bytes, the same head.
//
// Three parts, all under `<baseUrl>/mateu/v3/pwa/`:
//   manifest.webmanifest — the W3C web app manifest, derived like the mobile manifest
//     (MATEU_MOBILE_* > @mobileApp > the app); icons fall back to Mateu's own;
//   sw.js — the service worker (network first; caches only the shell and static files, never the
//     API or data), served with Service-Worker-Allowed so it controls the whole UI;
//   register.js — the external script that registers it.
//
// ON by default. MATEU_PWA_ENABLED=false turns it off; it is also off in development mode
// (MATEU_DEV=true). Off, the page carries none of it and the worker's URL answers a worker that
// unregisters itself. The files under ../../pwa are byte-identical copies of Java's resources.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mobileManifest } from "../core/mobileManifest.js";
import { normalizePublicBase } from "../core/publicBase.js";

export const PWA_ENV = "MATEU_PWA_ENABLED";
export const PWA_DIR = "/mateu/v3/pwa/";
export const MANIFEST = "manifest.webmanifest";
export const WORKER = "sw.js";
export const REGISTER = "register.js";
export const ICON_192 = "icon-192.png";
export const ICON_512 = "icon-512.png";
export const ICON_MASKABLE = "icon-maskable-512.png";
export const WORKER_OFF = "sw-off.js";
export const BACKGROUND_COLOR = "#ffffff";

const PNG = "image/png";
const SVG = "image/svg+xml";
const JAVASCRIPT = "text/javascript; charset=utf-8";
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/;
const RESOURCES = [WORKER, WORKER_OFF, REGISTER, ICON_192, ICON_512, ICON_MASKABLE];

/** Whether the UIs are served as PWAs: unless MATEU_PWA_ENABLED is false, and not in dev mode. */
export function pwaEnabled(): boolean {
  const dev = ["true", "1"].includes((process.env["MATEU_DEV"] ?? "").toLowerCase());
  return (process.env[PWA_ENV] ?? "").trim().toLowerCase() !== "false" && !dev;
}

export function isPwaEndpoint(path: string | undefined): boolean {
  return path !== undefined && path.includes(PWA_DIR);
}

/** The scope of a UI at `baseUrl`: "/" for the root UI, "/crm" otherwise. */
export function scopeOf(baseUrl: string | undefined): string {
  let v = (baseUrl ?? "").trim();
  let start = 0;
  let end = v.length;
  while (start < end && v[start] === "/") start++;
  while (end > start && v[end - 1] === "/") end--;
  v = v.slice(start, end);
  return "/" + v;
}

/** The folder of the files of a served UI: /mateu/v3/pwa/, /crm/mateu/v3/pwa/. */
export function dirOf(baseUrl: string | undefined): string {
  const scope = scopeOf(baseUrl);
  return (scope === "/" ? "" : scope) + PWA_DIR;
}

// ── The web app manifest ──────────────────────────────────────────────────────────────────

function derived(appType: Function | undefined): Record<string, unknown> {
  return mobileManifest(appType, undefined, { providers: [] });
}

export function webManifest(appType: Function | undefined, startUrl: string, scope: string): Record<string, unknown> {
  const d = derived(appType);
  const out: Record<string, unknown> = {
    id: startUrl,
    name: d["name"],
    short_name: d["shortName"],
    start_url: startUrl,
    scope,
    display: "standalone",
    background_color: BACKGROUND_COLOR,
  };
  const theme = themeColor(appType);
  if (theme !== undefined) out["theme_color"] = theme;
  out["icons"] = icons(appType);
  return out;
}

export function webManifestJson(appType: Function | undefined, startUrl: string, scope: string): string {
  return JSON.stringify(webManifest(appType, startUrl, scope));
}

/** The theme colour the UI declares (the mobile manifest's), when it is a hex colour. */
export function themeColor(appType: Function | undefined): string | undefined {
  const value = derived(appType)["themeColor"];
  return typeof value === "string" && HEX_COLOR.test(value) ? value : undefined;
}

function pathOf(url: string): string {
  let cut = url.length;
  for (const c of ["?", "#"]) {
    const at = url.indexOf(c);
    if (at >= 0 && at < cut) cut = at;
  }
  return url.slice(0, cut);
}

/** The icon the UI declares, normalised to a URL a manifest may carry, or undefined. */
export function declaredIcon(appType: Function | undefined): string | undefined {
  const value = derived(appType)["icon"];
  if (typeof value !== "string" || !value.trim()) return undefined;
  const icon = value.trim();
  const lower = icon.toLowerCase();
  if (lower.startsWith("data:")) return iconType(icon) !== undefined ? icon : undefined;
  if (lower.includes("<") || lower.includes('"') || lower.includes(" ")) return undefined;
  if (pathOf(lower).endsWith(".ico")) return undefined;
  if (lower.startsWith("https://")) return icon;
  if (lower.startsWith("//") || SCHEME.test(lower)) return undefined;
  return icon.startsWith("/") ? icon : "/" + icon;
}

/** The MIME type of an icon URL: an image type, "" for an unknown extension, undefined for an unusable data: URI. */
export function iconType(icon: string): string | undefined {
  const lower = icon.toLowerCase();
  if (lower.startsWith("data:")) {
    for (const kind of [PNG, "image/jpeg", "image/webp", "image/gif", SVG]) {
      if (lower.startsWith(`data:${kind};`) || lower.startsWith(`data:${kind},`)) return kind;
    }
    return undefined;
  }
  const path = pathOf(lower);
  if (path.endsWith(".png")) return PNG;
  if (path.endsWith(".svg")) return SVG;
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".gif")) return "image/gif";
  return "";
}

const icon = (src: string, sizes: string, purpose: string) => ({ src, sizes, type: PNG, purpose });

export function icons(appType: Function | undefined): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const declared = declaredIcon(appType);
  if (declared !== undefined) {
    const i: Record<string, unknown> = { src: declared, sizes: "any" };
    const kind = iconType(declared);
    if (kind) i["type"] = kind;
    i["purpose"] = "any";
    out.push(i);
  }
  out.push(icon(ICON_192, "192x192", "any"), icon(ICON_512, "512x512", "any"), icon(ICON_MASKABLE, "512x512", "maskable"));
  return out;
}

// ── The page's head ───────────────────────────────────────────────────────────────────────

/** Where a page finds the PWA's files. */
export interface PwaLinks {
  manifest: string;
  worker: string;
  register: string;
  appleTouchIcon: string;
  scope: string;
  precache?: string[];
}

export function servedLinks(baseUrl: string | undefined): PwaLinks {
  const d = dirOf(baseUrl);
  return { manifest: d + MANIFEST, worker: d + WORKER, register: d + REGISTER, appleTouchIcon: d + ICON_192, scope: scopeOf(baseUrl) };
}

/** A served page with the PWA's head (unchanged when switched off). `baseUrl` is the PUBLIC path of the UI. */
export function withPwa(html: string, baseUrl: string | undefined, appType: Function | undefined, buildId: string | undefined, packageVersion: string, publicBase?: string): string {
  if (!pwaEnabled()) return html;
  return withPwaHead(html, servedLinks(baseUrl), appType, buildId, packageVersion, publicBase);
}

/** Java's URLEncoder.encode(value, UTF-8): space → "+", only A-Za-z0-9.-*_ kept. */
function urlEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/%20/g, "+")
    .replace(/[!'()~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function attr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function withPwaHead(html: string, links: PwaLinks, appType: Function | undefined, buildId: string | undefined, packageVersion: string, publicBase?: string): string {
  if (!html.includes("</head>") || html.includes('rel="manifest"')) return html;
  let query = "?v=" + pwaVersion(html, buildId, packageVersion);
  for (const folder of staticFolders(html, publicBase)) query += "&s=" + urlEncode(folder);
  for (const file of links.precache ?? []) query += "&p=" + urlEncode(file);
  let head = `<link rel="manifest" href="${attr(links.manifest)}" crossorigin="use-credentials">`;
  const theme = themeColor(appType);
  if (theme !== undefined) head += `<meta name="theme-color" content="${attr(theme)}">`;
  const declared = declaredIcon(appType);
  const touch = declared !== undefined && !declared.startsWith("data:") && iconType(declared) !== SVG ? declared : links.appleTouchIcon;
  head += `<link rel="apple-touch-icon" href="${attr(touch)}">`;
  head += `<script src="${attr(links.register)}" data-sw="${attr(links.worker + query)}" data-scope="${attr(links.scope)}" defer></script>`;
  const at = html.indexOf("</head>");
  return html.slice(0, at) + head + html.slice(at);
}

/** A short hash of the page and the build: the worker's version. */
export function pwaVersion(html: string, buildId: string | undefined, packageVersion: string): string {
  return createHash("sha256")
    .update(html, "utf8")
    .update(`\n${buildId ?? "null"}\n${packageVersion}`, "utf8")
    .digest("hex")
    .slice(0, 16);
}

const SCRIPT_SRC = /<script\b[^>]*?\s(?:data-)?src\s*=\s*["']([^"']+)["']/gi;
const LINK = /<link\b[^>]*>/gi;
const LINK_REL = /\srel\s*=\s*["'][^"']*\b(stylesheet|modulepreload|preload)\b/i;
const LINK_HREF = /\shref\s*=\s*["']([^"']+)["']/i;

/** The folders a page loads its scripts and stylesheets from, which the worker may cache. */
export function staticFolders(html: string, publicBase?: string): string[] {
  const base = normalizePublicBase(publicBase);
  const urls = [...html.matchAll(SCRIPT_SRC)].map((m) => m[1]!);
  for (const m of html.matchAll(LINK)) {
    if (LINK_REL.test(m[0])) {
      const href = LINK_HREF.exec(m[0]);
      if (href) urls.push(href[1]!);
    }
  }
  const folders: string[] = [];
  for (const url of urls) {
    const folder = folderOf(url.trim(), base);
    if (folder !== undefined && !folders.includes(folder)) folders.push(folder);
    if (folders.length >= 8) break;
  }
  return folders;
}

function folderOf(url: string, base: string): string | undefined {
  const split = originAndPath(url);
  if (!split) return undefined;
  const [origin] = split;
  let path = split[1];
  const relative = !origin && !url.startsWith("/");
  path = pathOf(path);
  let under = "";
  if (base && relative) under = base;
  else if (base && !origin && path.startsWith(base + "/")) {
    under = base;
    path = path.slice(base.length);
  }
  const second = path.indexOf("/", 1);
  if (second < 0) return undefined;
  const segment = path.slice(1, second);
  if (["", "mateu", "..", "."].includes(segment)) return undefined;
  return origin + under + "/" + segment + "/";
}

function originAndPath(url: string): [string, string] | undefined {
  const lower = url.toLowerCase();
  if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("//")) {
    const protocolRelative = lower.startsWith("//");
    const start = protocolRelative ? 2 : url.indexOf("//") + 2;
    const slash = url.indexOf("/", start);
    if (slash < 0) return undefined;
    return [(protocolRelative ? "https:" : "") + url.slice(0, slash), url.slice(slash)];
  }
  if (SCHEME.test(lower) || lower.startsWith("#")) return undefined;
  if (url.startsWith("/")) return ["", url];
  return ["", "/" + (url.startsWith("./") ? url.slice(2) : url)];
}

// ── The files ─────────────────────────────────────────────────────────────────────────────

export interface PwaAsset {
  headers: Record<string, string>;
  body: Buffer;
}

function headers(contentType: string, cacheControl: string, workerScope?: string): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": contentType, "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" };
  if (workerScope !== undefined) h["Service-Worker-Allowed"] = workerScope;
  return h;
}

/** A PWA file of the UI at `baseUrl` (the public path), or undefined (a 404). */
export function pwaAsset(file: string | undefined, baseUrl: string | undefined, appType: Function | undefined): PwaAsset | undefined {
  if (file === undefined) return undefined;
  const on = pwaEnabled();
  const scope = scopeOf(baseUrl);
  if (file === MANIFEST) {
    if (!on) return undefined;
    return { headers: headers("application/manifest+json", "public, max-age=300"), body: Buffer.from(webManifestJson(appType, scope, scope), "utf8") };
  }
  if (file === WORKER) return { headers: headers(JAVASCRIPT, "no-cache", scope), body: pwaResource(on ? WORKER : WORKER_OFF) };
  if (file === REGISTER) return on ? { headers: headers(JAVASCRIPT, "no-cache"), body: pwaResource(REGISTER) } : undefined;
  if (file === ICON_192 || file === ICON_512 || file === ICON_MASKABLE) return { headers: headers(PNG, "public, max-age=86400"), body: pwaResource(file) };
  return undefined;
}

const cache = new Map<string, Buffer>();

/** The bytes of one of the shipped files (sw.js, the icons…). */
export function pwaResource(name: string): Buffer {
  if (!RESOURCES.includes(name)) throw new Error(`missing PWA resource ${name}`);
  let out = cache.get(name);
  if (!out) {
    out = readFileSync(new URL(`../../pwa/${name}`, import.meta.url));
    cache.set(name, out);
  }
  return out;
}
