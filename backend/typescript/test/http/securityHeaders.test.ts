import { describe, expect, test } from "vitest";
import { MateuHttp } from "../../src/index.js";
import { securityHeaders, securityHeadersFromEnv } from "../../src/http/securityHeaders.js";
import { HelloForm, SYNC_BODY } from "./fixture.js";

const quiet = { error: () => {}, warn: () => {} };

describe("security headers", () => {
  test("the defaults match the Java backends' SecurityHeaders", () => {
    const h = securityHeaders();
    expect(h["Content-Security-Policy"]).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    );
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Cross-Origin-Resource-Policy"]).toBe("same-site");
    expect(h["X-Frame-Options"]).toBe("SAMEORIGIN");
  });

  test("configurable, from options or the environment", () => {
    const env = securityHeadersFromEnv({ MATEU_SECURITY_HEADERS_CONNECT_SRC: "https://api.example.com", MATEU_SECURITY_HEADERS_FRAME_OPTIONS: "" });
    const h = securityHeaders(env);
    expect(h["Content-Security-Policy"]).toContain("connect-src 'self' https://api.example.com;");
    expect(h["X-Frame-Options"]).toBeUndefined();
    expect(securityHeaders({ enabled: "false" })).toEqual({});
  });

  test("every response carries them, page and API", async () => {
    const mateu = new MateuHttp([HelloForm], { logger: quiet, securityHeaders: { "script-src": "https://kc.example.com" } });
    const api = await mateu.handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: { "content-type": "application/json" }, body: SYNC_BODY });
    expect(api.headers["Content-Security-Policy"]).toContain("script-src 'self' https://kc.example.com;");
    expect(api.headers["X-Content-Type-Options"]).toBe("nosniff");
    const page = await mateu.handle({ method: "GET", path: "/", headers: { accept: "text/html" }, body: "" });
    expect(page.headers["Permissions-Policy"]).toContain("camera=()");
  });
});
