// The mobile-app UI manifest (GET <base>/mateu/v3/manifest) — the mirror of Java's MobileManifestTest,
// .NET's MobileManifestTests and Python's test_mobile_manifest.py. The JSON strings are the shared
// parity fixtures: every backend answers exactly these bytes.
import { afterEach, describe, expect, test } from "vitest";
import { app, MateuHttp, menuItem, mobileApp, releaseVersion, title, ui } from "../src/index.js";
import { mobileManifest, mobileManifestJson } from "../src/core/mobileManifest.js";

const ACME =
  '{"name":"Acme CRM","shortName":"CRM","icon":"/images/acme.svg","themeColor":"#1f6feb",' +
  '"wireVersion":"3.0","minAppVersion":"1.0.0","auth":{"type":"oidc",' +
  '"issuer":"https://auth.acme.com/realms/acme","clientId":"mateu-mobile",' +
  '"scopes":["openid","profile"],"loginOnStart":true,"providers":[{"id":"default","type":"oidc",' +
  '"label":"Sign in","icon":"key","issuer":"https://auth.acme.com/realms/acme","clientId":"mateu-mobile",' +
  '"scopes":["openid","profile"],"platforms":["mobile","desktop"]}]}}';
const PLAIN = '{"name":"Plain","shortName":"Plain","wireVersion":"3.0","minAppVersion":"1.0.0"}';

const SETTINGS = [
  "MATEU_MOBILE_NAME",
  "MATEU_MOBILE_SHORT_NAME",
  "MATEU_MOBILE_ICON",
  "MATEU_MOBILE_THEME_COLOR",
  "MATEU_MOBILE_MIN_APP_VERSION",
  "MATEU_MOBILE_OIDC_ISSUER",
  "MATEU_MOBILE_OIDC_CLIENT_ID",
  "MATEU_MOBILE_OIDC_SCOPES",
];

@ui("/mm-home")
@title("Home")
class MmHome {
  name = "";
}

@ui("")
@app("Acme CRM", { mobileQr: true })
@mobileApp({ shortName: "CRM", icon: "/images/acme.svg", themeColor: "#1f6feb", oidcIssuer: "https://auth.acme.com/realms/acme", oidcClientId: "mateu-mobile" })
class AcmeApp {
  @menuItem({ label: "Home", view: MmHome })
  home(): void {}
}

@app("Plain")
class PlainApp {}

@app("Branded", { accentColor: "#d2232a", favicon: "/favicon.png" })
class BrandedApp {}

@app("Logo", { logo: "/images/brand.svg", favicon: "/favicon.png" })
class LogoApp {}

class BackOffice {}

afterEach(() => {
  for (const s of SETTINGS) delete process.env[s];
});

/** A manifest body without the release version the package stamps (absent on a dev build). */
function withoutRelease(body: unknown): string {
  return String(body).replace(/"mateuVersion":"[^"]*",/, "");
}

describe("the mobile manifest", () => {
  test("the shared fixtures, byte for byte", () => {
    expect(mobileManifestJson(AcmeApp, undefined)).toBe(ACME);
    expect(mobileManifestJson(PlainApp, undefined)).toBe(PLAIN);
  });

  test("the app's accent colour, logo else favicon present it when nothing else does", () => {
    expect(mobileManifest(BrandedApp, undefined)["themeColor"]).toBe("#d2232a");
    expect(mobileManifest(BrandedApp, undefined)["icon"]).toBe("/favicon.png");
    expect(mobileManifest(LogoApp, undefined)["icon"]).toBe("/images/brand.svg");
  });

  test("settings win, also over @mobileApp", () => {
    process.env["MATEU_MOBILE_OIDC_ISSUER"] = "https://idp.example";
    process.env["MATEU_MOBILE_OIDC_CLIENT_ID"] = "app";
    process.env["MATEU_MOBILE_OIDC_SCOPES"] = "openid email";
    const plain = JSON.parse(mobileManifestJson(PlainApp, undefined));
    expect([plain.auth.type, plain.auth.issuer, plain.auth.clientId, plain.auth.scopes]).toEqual(["oidc", "https://idp.example", "app", ["openid", "email"]]);
    expect(plain.auth.providers[0].id).toBe("default");
    process.env["MATEU_MOBILE_NAME"] = "Acme (staging)";
    const acme = JSON.parse(mobileManifestJson(AcmeApp, undefined));
    expect([acme.name, acme.shortName, acme.auth.issuer]).toEqual(["Acme (staging)", "CRM", "https://idp.example"]);
  });

  test("auth needs both issuer and client id", () => {
    process.env["MATEU_MOBILE_OIDC_ISSUER"] = "https://idp.example";
    expect(JSON.parse(mobileManifestJson(PlainApp, undefined)).auth).toBeUndefined();
  });

  test("names: the humanized class, else Mateu", () => {
    expect(mobileManifest(BackOffice, undefined)["name"]).toBe("Back office");
    expect(mobileManifest(undefined, undefined)["name"]).toBe("Mateu");
  });

  test("mateuVersion only when it names a release", () => {
    expect(mobileManifest(PlainApp, "3.0.22")["mateuVersion"]).toBe("3.0.22");
    for (const [v, out] of [
      ["3.0.0-beta.33", "3.0.0-beta.33"],
      ["3.0-beta.33", "3.0-beta.33"],
      ["3.1.0", "3.1.0"],
      ["0.0.0-dev", undefined],
      ["3.0.0-SNAPSHOT", undefined],
      [undefined, undefined],
    ] as const) expect(releaseVersion(v)).toBe(out);
  });

  test("the endpoint is public and cacheable, under the mount too", async () => {
    const out = await new MateuHttp([AcmeApp, MmHome]).handle({ method: "GET", path: "/mateu/v3/manifest", headers: {} });
    expect(out.status).toBe(200);
    // the release build stamps its own version (mateuVersion); the rest of the manifest is fixed
    expect(withoutRelease(out.body)).toBe(ACME);
    expect(out.headers["Content-Type"]).toBe("application/json");
    expect(out.headers["Cache-Control"]).toBe("public, max-age=300");
    expect(out.headers["X-Content-Type-Options"]).toBe("nosniff");
    const mounted = await new MateuHttp([AcmeApp, MmHome], { baseUrl: "/crm" }).handle({ method: "GET", path: "/crm/mateu/v3/manifest", headers: {} });
    expect(withoutRelease(mounted.body)).toBe(ACME);
  });

  test("@app({ mobileQr }) shows the Open on mobile button", async () => {
    const out = await new MateuHttp([AcmeApp, MmHome]).handle({
      method: "POST",
      path: "/mateu/v3/sync/",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ route: "", consumedRoute: "_empty" }),
    });
    expect(JSON.parse(String(out.body)).fragments[0].component.metadata.mobileQr).toBe(true);
  });
});
