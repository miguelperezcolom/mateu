// Serving a web renderer's page and assets, like a Java app (IndexPage, SpaFallback,
// StaticAssetCaching, AssetCompression) and the ports (.NET UiPage, Python ui_page): point the
// `ui` option / MATEU_UI at a renderer jar (io.mateu:mateu-vaadin, mateu-redwood, …) or at its
// extracted `static/` folder. Texts and markers are the other servers', byte for byte.
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, relative as relativePath, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { ZipFile } from "./zip.js";
import { trimLeadingSlashes, trimTrailingSlashes } from "../core/paths.js";
import { withColorScheme } from "../core/colorSchemes.js";
import { normalizePublicBase, rewriteUnderPublicBase } from "../core/publicBase.js";

export const ENV_VAR = "MATEU_UI";
export const JAR_PREFIX = "static/";
export const INDEX = "_index.html";
/** The renderer jars' page for a CDN / static host: a backend never serves it. */
export const DEPLOYABLE_PAGE = "index.html";
export const TITLE_MARKER = "AQUIELTITULODELAPAGINA";
export const UI_FROM = "<!-- AQUIUI -->";
export const UI_TO = "<!-- HASTAAQUIUI -->";
export const FAVICON_MARKER = "<!-- AQUIFAVICON -->";
export const DEFAULT_FAVICON = '<link rel="icon" type="image/svg+xml" href="/assets/mateu-icon.svg" />';
export const MARKERS = ["<!-- AQUIFAVICON -->", "<!-- AQUIKEYCLOAK -->", "<!-- AQUIJS -->", "<!-- HASTAAQUIJS -->", "<!-- AQUIUI -->", "<!-- HASTAAQUIUI -->"];

/** Java's IndexPage.DEFERRED_BOOT, byte for byte. */
export const DEFERRED_BOOT =
  "<script>(function(){var all=document.getElementsByTagName('script'),d=[];" +
  "for(var j=0;j<all.length;j++){if(all[j].type==='text/mateu-deferred')d.push(all[j]);}" +
  "if(!d.length)return;" +
  "function fail(u){console.log('mateu: deferred boot failed',u);" +
  "if(document.getElementById('mateu-boot-failed'))return;" +
  "var f=document.createElement('div');f.id='mateu-boot-failed';f.setAttribute('role','alert');" +
  "f.setAttribute('style','font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;max-width:40rem;margin:15vh auto;padding:1.5rem;line-height:1.5;color:#1a1a1a;background:#fff;border:1px solid #ddd;border-radius:8px;');" +
  "f.innerHTML='<h1 style=\"font-size:1.4rem;margin:0 0 .5rem\">The application could not start</h1>'" +
  "+'<p>A script it needs could not be loaded:</p><p><code style=\"word-break:break-all\"></code></p>'" +
  "+'<p>Check your network connection, or whether a proxy or a content security policy blocks it.</p>'" +
  "+'<p><a href=\"\">Try again</a></p>';" +
  "f.querySelector('code').textContent=u;" +
  "f.querySelector('a').addEventListener('click',function(e){e.preventDefault();location.reload();});" +
  "document.body.appendChild(f);}" +
  "var i=0;(function n(){if(i>=d.length)return;var o=d[i++],s=document.createElement('script');" +
  "for(var k=0;k<o.attributes.length;k++){var a=o.attributes[k];" +
  "if(a.name==='type'||a.name==='data-src')continue;s.setAttribute(a.name,a.value);}" +
  "var u=o.getAttribute('data-src');" +
  "if(u){s.onload=n;s.onerror=function(){fail(u);};s.src=u;}else{s.text=o.textContent;}" +
  "o.parentNode.replaceChild(s,o);if(!u)n();})();})();</script>";

const REVALIDATE_FOLDERS = ["assets", "js", "myassets", "_redwood"];
export const IMMUTABLE_CACHE_CONTROL = "max-age=31536000, public, immutable";
export const REVALIDATE_CACHE_CONTROL = "no-cache";
export const GZIP_MIN_BYTES = 1024;

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".html": "text/html; charset=utf-8",
  ".map": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};
const COMPRESSIBLE = new Set([".js", ".mjs", ".css", ".html", ".htm", ".json", ".map", ".svg", ".txt", ".md", ".xml", ".wasm"]);
const ASSET =
  /\.(?:js|mjs|cjs|map|css|html?|json|webmanifest|xml|txt|csv|pdf|png|jpe?g|gif|webp|avif|svg|ico|bmp|tiff?|woff2?|ttf|otf|eot|mp4|webm|ogg|mp3|wav|m4a|wasm|zip|gz|br|ya?ml|md|bcmap)$/i;

function ext(path: string): string {
  const name = path.split("?", 1)[0]!.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function withoutMarkers(html: string): string {
  for (const m of MARKERS) html = html.split(m).join("");
  return html;
}

function attr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** Java's IndexPage.mountUi: the AQUIUI region becomes a `<mateu-ui>` aimed at the mount. */
export function mountUi(html: string, baseUrl: string, debug = false, publicBase?: string): string {
  const start = html.indexOf(UI_FROM);
  const end = html.indexOf(UI_TO);
  if (start < 0 || end < start) return html;
  // under a public base the root aims at the PUBLIC path of the mount and carries publicBase
  const b = normalizePublicBase(publicBase);
  const mount = b + baseUrl;
  const root =
    `<mateu-ui baseUrl="${attr(mount)}" pathPrefix="${attr(mount)}"` +
    (b ? ` publicBase="${attr(b)}"` : "") +
    (debug ? ' debug="true"' : "") +
    ' style="width:100%;height:100vh;"></mateu-ui>';
  return html.slice(0, start) + root + DEFERRED_BOOT + html.slice(end);
}

/** The renderer's page aimed at `baseUrl` (the mount, "" for the root) and titled. */
export function renderIndex(template: string, baseUrl: string, title: string, debug = false, colorScheme?: string, publicBase?: string): string {
  let html = template.split(FAVICON_MARKER).join(DEFAULT_FAVICON).split(TITLE_MARKER).join(title);
  // the template's own root-relative URLs under the public base, BEFORE the root element, which is
  // written for it already
  const b = normalizePublicBase(publicBase);
  html = rewriteUnderPublicBase(html, b);
  // the app's default colour scheme, ahead of the early theme script (no flash of the other one)
  return withColorScheme(withoutMarkers(mountUi(html, baseUrl, debug, b)), colorScheme);
}

export function isAsset(path: string | undefined): boolean {
  if (!path) return false;
  const bare = path.split("?", 1)[0]!;
  return ASSET.test(bare.split("/").pop() ?? "");
}

export function spaCandidate(path: string): boolean {
  return Boolean(path) && path !== "/" && !isAsset(path) && !path.startsWith("/mateu") && !path.includes("/mateu/v3/");
}

export function acceptsHtml(accept: string | undefined): boolean {
  return accept === undefined || !accept.trim() || accept.includes("text/html");
}

export function underMount(path: string, baseUrl: string): boolean {
  if (!baseUrl) return true;
  return path === baseUrl || path.startsWith(baseUrl + "/");
}

export function cacheControlFor(path: string): string | undefined {
  if (!path.startsWith("/")) return undefined;
  if (path.startsWith("/version_") && path.indexOf("/", 1) > 0) return IMMUTABLE_CACHE_CONTROL;
  for (const folder of REVALIDATE_FOLDERS) if (path.startsWith("/" + folder + "/")) return REVALIDATE_CACHE_CONTROL;
  return undefined;
}

export function compressible(path: string): boolean {
  return COMPRESSIBLE.has(ext(path));
}

export function acceptsGzip(acceptEncoding: string | undefined): boolean {
  if (!acceptEncoding || !acceptEncoding.trim()) return false;
  let star: boolean | undefined;
  for (const part of acceptEncoding.split(",")) {
    const pieces = part.trim().split(";");
    const coding = pieces[0]!.trim().toLowerCase();
    let refused = false;
    for (const param of pieces.slice(1)) {
      const p = param.trim().toLowerCase().replace(/ /g, "");
      if (p.startsWith("q=")) {
        const q = Number(p.slice(2));
        refused = !Number.isFinite(q) || q <= 0;
      }
    }
    if (coding === "gzip" || coding === "x-gzip") return !refused;
    if (coding === "*") star = !refused;
  }
  return star === true;
}

export function weakEtag(size: number, modifiedMs: number): string | undefined {
  if (size < 0 || modifiedMs <= 0) return undefined;
  return `W/"${size.toString(16)}-${Math.trunc(modifiedMs).toString(16)}"`;
}

export function gzipEtag(etag: string | undefined): string | undefined {
  if (!etag || !etag.endsWith('"')) return etag;
  return etag.slice(0, -1) + '-gzip"';
}

export function httpDate(modifiedMs: number): string {
  return new Date(modifiedMs).toUTCString();
}

export function notModified(ifNoneMatch: string | undefined, ifModifiedSince: string | undefined, etag: string | undefined, modifiedMs: number): boolean {
  if (ifNoneMatch && ifNoneMatch.trim()) {
    if (!etag) return false;
    if (ifNoneMatch.trim() === "*") return true;
    const opaque = (t: string) => (t.trim().startsWith("W/") ? t.trim().slice(2) : t.trim());
    return ifNoneMatch.split(",").some((t) => opaque(t) === opaque(etag));
  }
  if (ifModifiedSince && modifiedMs > 0) {
    const since = Date.parse(ifModifiedSince.trim());
    if (Number.isNaN(since)) return false;
    return Math.floor(modifiedMs / 1000) <= Math.floor(since / 1000);
  }
  return false;
}

/** What a browser gets at the mount of a server that serves no renderer (status 404). */
export function apiHintPage(baseUrl: string): string {
  const mount = trimTrailingSlashes(baseUrl);
  const esc = mount.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>Mateu API</title></head>" +
    '<body style="font-family:system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem;line-height:1.5">' +
    "<h1>This server answers the Mateu API</h1>" +
    `<p>It serves the sync API at <code>POST ${esc}/mateu/v3/sync/{route}</code>, which every Mateu ` +
    "renderer (web, mobile, IDE) can render, but no web page.</p>" +
    `<p>To open the app in this browser, set <code>${ENV_VAR}</code> to the ` +
    "<code>io.mateu:mateu-vaadin</code> (or <code>mateu-redwood</code>, <code>mateu-primer</code>, <code>mateu-ui5</code>, <code>mateu-slds</code>) jar, or to its " +
    "<code>static/</code> folder, and restart; or pass the same location as <code>ui</code> when " +
    "registering Mateu.</p></body></html>"
  );
}

export function contentTypeOf(path: string): string {
  return CONTENT_TYPES[ext(path)] ?? "application/octet-stream";
}

function safeRelative(relative: string): string | undefined {
  const r = trimLeadingSlashes(relative);
  if (!r || r.split("/").some((s) => s === "" || s === "." || s === "..")) return undefined;
  return r;
}

/** A web renderer's files: its `static/` folder (or a renderer's `dist/`), or the jar itself. */
export class RendererFiles {
  private readonly zip?: ZipFile;

  private constructor(readonly location: string) {
    if (statSync(location).isFile()) this.zip = new ZipFile(location);
  }

  static at(location: string): RendererFiles {
    const path = resolve(location.replace(/^~(?=\/)/, process.env["HOME"] ?? "~"));
    if (!existsSync(path)) throw new Error(`Mateu UI renderer not found at ${path}`);
    const files = new RendererFiles(path);
    if (files.read(INDEX) === undefined) {
      throw new Error(
        `${path} is not a Mateu web renderer: no ${INDEX} (expected the static/ folder of ` +
          "io.mateu:mateu-vaadin, mateu-redwood, mateu-primer, mateu-ui5 or mateu-slds, or the jar itself)",
      );
    }
    return files;
  }

  read(relative: string): Buffer | undefined {
    const r = safeRelative(relative);
    if (!r) return undefined;
    if (this.zip) return this.zip.read(JAR_PREFIX + r);
    const file = resolve(this.location, r);
    const rel = relativePath(this.location, file);
    if (rel.startsWith("..") || rel.split(sep).includes("..")) return undefined;
    try {
      return statSync(file).isFile() ? readFileSync(file) : undefined;
    } catch {
      return undefined;
    }
  }

  /** `[size, modified ms]` of a file of this renderer, undefined when it is none. */
  stamp(relative: string): [number, number] | undefined {
    const r = safeRelative(relative);
    if (!r) return undefined;
    if (this.zip) {
      const e = this.zip.entries.get(JAR_PREFIX + r);
      return e && !e.name.endsWith("/") ? [e.size, e.modifiedMs] : undefined;
    }
    try {
      const st = statSync(resolve(this.location, r));
      return st.isFile() ? [st.size, Math.trunc(st.mtimeMs)] : undefined;
    } catch {
      return undefined;
    }
  }

  indexTemplate(): string {
    const data = this.read(INDEX);
    if (!data) throw new Error(`${this.location} has no ${INDEX}`);
    return data.toString("utf8");
  }
}

/** The renderer to serve: `ui` when given, else MATEU_UI, else none (API only). */
export function configuredRenderer(ui: string | undefined | null): RendererFiles | undefined {
  const location = ui ?? process.env[ENV_VAR];
  if (!location || !location.trim()) return undefined;
  return RendererFiles.at(location);
}

const gzips = new Map<string, Buffer>();

/** The gzip bytes of a renderer file, once per version of it (path + size + mtime). */
export function gzipped(path: string, raw: Buffer, stamp: [number, number]): Buffer {
  const key = `${path}|${stamp[0]}|${stamp[1]}`;
  let out = gzips.get(key);
  if (!out) {
    out = gzipSync(raw, { level: 9 });
    gzips.set(key, out);
    if (gzips.size > 512) gzips.delete(gzips.keys().next().value!);
  }
  return out;
}
