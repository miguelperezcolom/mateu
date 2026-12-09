// Every UI as an installable Progressive Web App — the mirror of Java's PwaTest, .NET's PwaTests and
// Python's test_pwa.py. The manifest strings are the shared parity fixtures; the worker,
// registration script and icons are byte-identical copies of Java's resources.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { app, MateuHttp, mobileApp, ui } from "../src/index.js";
import * as pwa from "../src/http/pwa.js";
import { renderIndex, spaCandidate } from "../src/http/ui-page.js";
import { normalizePublicBase, publicBaseOf, rewriteUnderPublicBase } from "../src/core/publicBase.js";

const JAVA_RESOURCES = resolve(dirname(fileURLToPath(import.meta.url)), "../../shared/core/src/main/resources/io/mateu/core/infra/pwa");

const PLAIN_MANIFEST =
  '{"id":"/","name":"Plain","short_name":"Plain","start_url":"/","scope":"/",' +
  '"display":"standalone","background_color":"#ffffff","icons":[' +
  '{"src":"icon-192.png","sizes":"192x192","type":"image/png","purpose":"any"},' +
  '{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any"},' +
  '{"src":"icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}';

const ACME_MANIFEST =
  '{"id":"/crm","name":"Acme CRM","short_name":"CRM","start_url":"/crm",' +
  '"scope":"/crm","display":"standalone","background_color":"#ffffff",' +
  '"theme_color":"#1f6feb","icons":[' +
  '{"src":"/images/acme.svg","sizes":"any","type":"image/svg+xml","purpose":"any"},' +
  '{"src":"icon-192.png","sizes":"192x192","type":"image/png","purpose":"any"},' +
  '{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any"},' +
  '{"src":"icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}';

const VAADIN_PAGE =
  '<html><head><title>T</title><script src="/assets/mateu-theme.js"></script>' +
  '<script type="module" crossorigin src="/assets/mateu-vaadin.js"></script>' +
  '<link rel="stylesheet" href="/assets/index.css"><link rel="icon" href="/api/me.png">' +
  "</head><body></body></html>";

@app("Acme CRM")
@mobileApp({ shortName: "CRM", themeColor: "#1f6feb", icon: "/images/acme.svg" })
class AcmeApp {}

@app("Plain")
class PlainApp {}

function source(icon?: string, theme?: string): Function {
  @app("X")
  @mobileApp({ icon: icon ?? "", themeColor: theme ?? "" })
  class X {}
  return X;
}

afterEach(() => {
  for (const s of ["MATEU_PWA_ENABLED", "MATEU_DEV", "MATEU_MOBILE_ICON", "MATEU_MOBILE_THEME_COLOR", "MATEU_PUBLIC_BASE_PATH", "MATEU_FORWARDED_PREFIX_TRUSTED"]) delete process.env[s];
});

describe("the web app manifest", () => {
  test("is derived like the mobile one", () => {
    expect(pwa.webManifestJson(PlainApp, "/", "/")).toBe(PLAIN_MANIFEST);
    expect(pwa.webManifestJson(AcmeApp, "/crm", "/crm")).toBe(ACME_MANIFEST);
  });

  test("a setting wins as for the mobile manifest", () => {
    process.env["MATEU_MOBILE_THEME_COLOR"] = "#000000";
    process.env["MATEU_MOBILE_ICON"] = "https://cdn.acme.com/icon-512.png";
    const json = pwa.webManifestJson(AcmeApp, "/", "/");
    expect(json).toContain('"theme_color":"#000000"');
    expect(json).toContain('{"src":"https://cdn.acme.com/icon-512.png","sizes":"any","type":"image/png","purpose":"any"}');
  });

  test("only hex theme colours and safe icons are kept", () => {
    const json = pwa.webManifestJson(source("http://insecure.example/logo.png", "red"), "/", "/");
    expect(json).not.toContain("theme_color");
    expect(json).not.toContain("insecure");
    expect(pwa.declaredIcon(source("logo.png"))).toBe("/logo.png");
    expect(pwa.declaredIcon(source("/favicon.ico"))).toBeUndefined();
    expect(pwa.declaredIcon(source("javascript:alert(1)"))).toBeUndefined();
    expect(pwa.declaredIcon(source("data:text/html,<b>"))).toBeUndefined();
    expect(pwa.declaredIcon(source("data:image/png;base64,AAAA"))).toBe("data:image/png;base64,AAAA");
    expect(pwa.declaredIcon(source("//cdn.example/x.png"))).toBeUndefined();
    expect(pwa.declaredIcon(source('/a"b.png'))).toBeUndefined();
    expect(pwa.declaredIcon(undefined)).toBeUndefined();
    expect(pwa.iconType("/x.webp?v=1")).toBe("image/webp");
    expect(pwa.iconType("/x.JPEG")).toBe("image/jpeg");
    expect(pwa.iconType("/x")).toBe("");
    expect(pwa.icons(source("/icon"))[0]).toEqual({ src: "/icon", sizes: "any", purpose: "any" });
  });

  test("scopes and folders", () => {
    expect(pwa.scopeOf("")).toBe("/");
    expect(pwa.scopeOf(undefined)).toBe("/");
    expect(pwa.scopeOf("/crm/")).toBe("/crm");
    expect(pwa.scopeOf("back-office")).toBe("/back-office");
    expect(pwa.dirOf("")).toBe("/mateu/v3/pwa/");
    expect(pwa.dirOf("/crm")).toBe("/crm/mateu/v3/pwa/");
  });
});

describe("the page's head", () => {
  test("gets the manifest, the colour and the worker", () => {
    const html = pwa.withPwa(VAADIN_PAGE, "/crm", AcmeApp, undefined, "0.0.0-dev");
    expect(html).toContain('<link rel="manifest" href="/crm/mateu/v3/pwa/manifest.webmanifest" crossorigin="use-credentials">');
    expect(html).toContain('<meta name="theme-color" content="#1f6feb">');
    // an SVG icon is no iOS home-screen icon: Mateu's PNG instead
    expect(html).toContain('<link rel="apple-touch-icon" href="/crm/mateu/v3/pwa/icon-192.png">');
    expect(html).toContain('<script src="/crm/mateu/v3/pwa/register.js" data-sw="/crm/mateu/v3/pwa/sw.js?v=');
    expect(html).toContain('&amp;s=%2Fassets%2F" data-scope="/crm" defer></script></head>');
    expect(html).not.toContain("%2Fapi%2F");
  });

  test("the head markup is Java's byte for byte", () => {
    const page = "<html><head></head><body></body></html>";
    const links = { manifest: "/m.webmanifest", worker: "/sw.js", register: "/r.js", appleTouchIcon: "/i.png", scope: "/", precache: ["/a b/~x*.json"] };
    const html = pwa.withPwaHead(page, links, source("https://cdn.example/a.png?x=1&y=2", "#fff"), "b1", "v");
    const v = pwa.pwaVersion(page, "b1", "v");
    expect(html).toBe(
      '<html><head><link rel="manifest" href="/m.webmanifest" crossorigin="use-credentials">' +
        '<meta name="theme-color" content="#fff">' +
        '<link rel="apple-touch-icon" href="https://cdn.example/a.png?x=1&amp;y=2">' +
        `<script src="/r.js" data-sw="/sw.js?v=${v}&amp;p=%2Fa+b%2F%7Ex*.json" data-scope="/" defer>` +
        "</script></head><body></body></html>",
    );
  });

  test("a page without head or with a manifest is left alone", () => {
    const links = pwa.servedLinks("");
    expect(pwa.withPwaHead("<p>x</p>", links, undefined, "b", "v")).toBe("<p>x</p>");
    const page = '<head><link rel="manifest" href="/x"></head>';
    expect(pwa.withPwaHead(page, links, undefined, "b", "v")).toBe(page);
  });

  test("the worker version follows the page and the build", () => {
    const versionOf = (html: string) => html.slice(html.indexOf("sw.js?v=") + 8, html.indexOf("sw.js?v=") + 24);
    const a = pwa.withPwa(VAADIN_PAGE, "", undefined, "build", "v");
    expect(versionOf(a)).toHaveLength(16);
    expect(versionOf(a)).not.toBe(versionOf(pwa.withPwa(VAADIN_PAGE.replace("mateu-vaadin.js", "x.js"), "", undefined, "build", "v")));
    expect(versionOf(a)).toBe(versionOf(pwa.withPwa(VAADIN_PAGE, "", undefined, "build", "v")));
    expect(versionOf(a)).not.toBe(versionOf(pwa.withPwa(VAADIN_PAGE, "", undefined, "another build", "v")));
  });

  test("static folders are where scripts and stylesheets come from", () => {
    const redwood =
      '<head><base href="/"><link rel="preconnect" href="https://static.oracle.com">' +
      '<link rel="stylesheet" type="text/css" href="https://static.oracle.com/cdn/jet/18/x.css">' +
      '<link rel="stylesheet" href="_redwood/resources/css/app.css?v=1">' +
      '<script type="text/mateu-deferred" data-src="https://static.oracle.com/cdn/jet/require.js"></script>' +
      '<script src="/mateu/v3/x.js"></script><script src="/root.js"></script>' +
      '<script src="data:text/javascript,1"></script></head>';
    expect(pwa.staticFolders(redwood)).toEqual(["https://static.oracle.com/cdn/", "/_redwood/"]);
    expect(pwa.staticFolders('<script src="//cdn.x.com/lib/a.js"></script><script src="./js/b.js">')).toEqual(["https://cdn.x.com/lib/", "/js/"]);
    expect(pwa.staticFolders('<script src="https://cdn.x.com"></script><script src="#x/y">')).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => `<script src="/f${i}/a.js"></script>`).join("");
    expect(pwa.staticFolders(many)).toHaveLength(8);
    // under a public base: the segment BELOW it, never the base itself
    expect(pwa.staticFolders('<script src="/crm/assets/a.js"></script>', "/crm")).toEqual(["/crm/assets/"]);
  });
});

describe("switches and files", () => {
  test("switched off, the page is untouched and the worker unregisters", () => {
    process.env["MATEU_PWA_ENABLED"] = "FALSE";
    expect(pwa.pwaEnabled()).toBe(false);
    expect(pwa.withPwa(VAADIN_PAGE, "", undefined, undefined, "v")).toBe(VAADIN_PAGE);
    expect(pwa.pwaAsset(pwa.MANIFEST, "", PlainApp)).toBeUndefined();
    expect(pwa.pwaAsset(pwa.REGISTER, "", PlainApp)).toBeUndefined();
    const worker = pwa.pwaAsset(pwa.WORKER, "", PlainApp)!;
    expect(worker.body.toString()).toContain("unregister()");
    expect(worker.body.equals(pwa.pwaResource(pwa.WORKER_OFF))).toBe(true);
  });

  test("off in development mode, on by default", () => {
    expect(pwa.pwaEnabled()).toBe(true);
    process.env["MATEU_DEV"] = "true";
    expect(pwa.pwaEnabled()).toBe(false);
  });

  test("the files", () => {
    const manifest = pwa.pwaAsset(pwa.MANIFEST, "/crm", AcmeApp)!;
    expect(manifest.body.toString()).toBe(ACME_MANIFEST);
    expect(manifest.headers).toEqual({ "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" });
    const worker = pwa.pwaAsset(pwa.WORKER, "/crm", AcmeApp)!;
    expect(worker.headers).toEqual({
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Service-Worker-Allowed": "/crm",
    });
    expect(worker.body.toString()).toContain("networkFirst");
    expect(pwa.pwaAsset(pwa.REGISTER, "/crm", AcmeApp)!.headers["Service-Worker-Allowed"]).toBeUndefined();
    for (const icon of [pwa.ICON_192, pwa.ICON_512, pwa.ICON_MASKABLE]) {
      const served = pwa.pwaAsset(icon, "/crm", AcmeApp)!;
      expect(served.headers["Content-Type"]).toBe("image/png");
      expect(served.headers["Cache-Control"]).toBe("public, max-age=86400");
      expect(served.body.subarray(0, 4).toString("latin1")).toBe("\x89PNG");
    }
    expect(pwa.pwaAsset("../secret", "/crm", AcmeApp)).toBeUndefined();
    expect(pwa.pwaAsset("sw-off.js", "/crm", AcmeApp)).toBeUndefined();
    expect(() => pwa.pwaResource("../secret")).toThrow();
  });

  test.each(["sw.js", "sw-off.js", "register.js", "icon-192.png", "icon-512.png", "icon-maskable-512.png"])("%s is Java's byte for byte", (name) => {
    const java = join(JAVA_RESOURCES, name);
    if (!existsSync(java)) return;
    expect(pwa.pwaResource(name).equals(readFileSync(java))).toBe(true);
  });

  test("the SPA fallback never answers the PWA files", () => {
    expect(spaCandidate("/crm/mateu/v3/pwa/sw.js")).toBe(false);
    expect(pwa.isPwaEndpoint("/crm/mateu/v3/pwa/sw.js")).toBe(true);
    expect(pwa.isPwaEndpoint(undefined)).toBe(false);
  });
});

describe("served by the HTTP core", () => {
  @ui("")
  @app("Acme CRM")
  @mobileApp({ shortName: "CRM", themeColor: "#1f6feb", icon: "/images/acme.svg" })
  class Served {}

  function rendererDir(): string {
    const dir = mkdtempSync(join(tmpdir(), "mateu-pwa-"));
    writeFileSync(
      join(dir, "_index.html"),
      '<html><head><title>AQUIELTITULODELAPAGINA</title><script type="module" src="/assets/mateu-vaadin.js"></script></head><body><!-- AQUIUI --><!-- HASTAAQUIUI --></body></html>',
    );
    return dir;
  }

  test("the page carries the head; the files answer under the mount", async () => {
    const m = new MateuHttp([Served], { ui: rendererDir(), baseUrl: "/crm" });
    const page = String((await m.handle({ method: "GET", path: "/crm", headers: { accept: "text/html" } })).body);
    expect(page).toContain('<link rel="manifest" href="/crm/mateu/v3/pwa/manifest.webmanifest"');
    expect(page).toContain("s=%2Fassets%2F");
    const manifest = await m.handle({ method: "GET", path: "/crm/mateu/v3/pwa/manifest.webmanifest", headers: {} });
    expect(String(manifest.body)).toBe(ACME_MANIFEST);
    const worker = await m.handle({ method: "GET", path: "/crm/mateu/v3/pwa/sw.js", headers: {} });
    expect(worker.headers["Service-Worker-Allowed"]).toBe("/crm");
    expect((await m.handle({ method: "GET", path: "/crm/mateu/v3/pwa/nope.js", headers: {} })).status).toBe(404);
  });

  test("under a public base: the page, the root element and the PWA scope are the public ones", async () => {
    const m = new MateuHttp([Served], { ui: rendererDir(), baseUrl: "/x", publicBasePath: "/crm" });
    const page = String((await m.handle({ method: "GET", path: "/x", headers: { accept: "text/html" } })).body);
    expect(page).toContain('<mateu-ui baseUrl="/crm/x" pathPrefix="/crm/x" publicBase="/crm"');
    expect(page).toContain('src="/crm/assets/mateu-vaadin.js"');
    expect(page).toContain('href="/crm/x/mateu/v3/pwa/manifest.webmanifest"');
    expect(page).toContain("s=%2Fcrm%2Fassets%2F");
    const worker = await m.handle({ method: "GET", path: "/x/mateu/v3/pwa/sw.js", headers: {} });
    expect(worker.headers["Service-Worker-Allowed"]).toBe("/crm/x");
  });

  test("X-Forwarded-Prefix is read only when trusted", async () => {
    const forwarded = { accept: "text/html", "x-forwarded-prefix": "/crm" };
    const untrusted = new MateuHttp([Served], { ui: rendererDir() });
    expect(String((await untrusted.handle({ method: "GET", path: "/", headers: forwarded })).body)).toContain('<mateu-ui baseUrl="" ');
    const trusted = new MateuHttp([Served], { ui: rendererDir(), forwardedPrefixTrusted: true });
    expect(String((await trusted.handle({ method: "GET", path: "/", headers: forwarded })).body)).toContain('<mateu-ui baseUrl="/crm" pathPrefix="/crm" publicBase="/crm"');
    process.env["MATEU_FORWARDED_PREFIX_TRUSTED"] = "true";
    const byEnv = new MateuHttp([Served], { ui: rendererDir() });
    expect(String((await byEnv.handle({ method: "GET", path: "/", headers: forwarded })).body)).toContain('publicBase="/crm"');
  });
});

describe("the public base path", () => {
  test("normalises to a plain path", () => {
    expect(normalizePublicBase(undefined)).toBe("");
    expect(normalizePublicBase(" /crm/ ")).toBe("/crm");
    expect(normalizePublicBase("crm")).toBe("/crm");
    expect(normalizePublicBase("/")).toBe("");
    expect(normalizePublicBase("/a,/b")).toBe("/a");
    expect(normalizePublicBase('/a"><script>')).toBe("");
  });

  test("setting > trusted header", () => {
    expect(publicBaseOf("/a", "/b", true)).toBe("/a");
    expect(publicBaseOf(undefined, "/b", true)).toBe("/b");
    expect(publicBaseOf(undefined, "/b", false)).toBe("");
    process.env["MATEU_PUBLIC_BASE_PATH"] = "/env";
    expect(publicBaseOf(undefined, "/b", true)).toBe("/env");
  });

  test("rewrites root-relative urls, never protocol-relative ones", () => {
    expect(rewriteUnderPublicBase('<script src="/a.js"></script><a href="//x.com/">', "/crm")).toBe('<script src="/crm/a.js"></script><a href="//x.com/">');
    expect(rewriteUnderPublicBase("<script>var c={BASE_URL: '/_redwood/'}</script>", "/crm")).toBe("<script>var c={BASE_URL: '/crm/_redwood/'}</script>");
    expect(renderIndex("<html><head></head><body><!-- AQUIUI --><!-- HASTAAQUIUI --></body></html>", "/x", "T", false, undefined, "/crm")).toContain(
      '<mateu-ui baseUrl="/crm/x" pathPrefix="/crm/x" publicBase="/crm"',
    );
  });
});
