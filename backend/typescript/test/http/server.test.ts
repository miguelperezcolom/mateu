import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { MateuHttp } from "../../src/index.js";
import { HelloForm, SYNC_BODY } from "./fixture.js";

const quiet = { error: () => {}, warn: () => {} };
const json = { "content-type": "application/json" };

function mateu(options = {}) {
  return new MateuHttp([HelloForm], { logger: quiet, ...options });
}

describe("MateuHttp", () => {
  test("answers a sync request with the wire and the build id", async () => {
    const out = await mateu().handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: json, body: SYNC_BODY });
    expect(out.status).toBe(200);
    const body = JSON.parse(String(out.body));
    expect(body.wireVersion).toBe("3.0");
    expect(body.fragments[0].component.type).toBe("ServerSide");
    expect(out.headers["X-Mateu-Build"]).toMatch(/^[0-9a-f]{16}$/);
    expect(out.headers["X-Mateu-Correlation-Id"]).toBeTruthy();
  });

  test("the build id can be pinned", async () => {
    const out = await mateu({ buildId: "release 7!" }).handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: json, body: SYNC_BODY });
    expect(out.headers["X-Mateu-Build"]).toBe("release7");
  });

  test("refuses a body that is not JSON (415)", async () => {
    const out = await mateu().handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: { "content-type": "text/plain" }, body: SYNC_BODY });
    expect(out.status).toBe(415);
    expect(out.body).toBe("Mateu endpoints accept only application/json bodies");
  });

  test("CORS is off by default and echoes a listed origin", async () => {
    const off = await mateu().handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: { ...json, origin: "https://evil.example" }, body: SYNC_BODY });
    expect(off.headers["Access-Control-Allow-Origin"]).toBeUndefined();
    const on = await mateu({ corsOrigins: ["https://app.example"] }).handle({
      method: "POST",
      path: "/mateu/v3/sync/hello",
      headers: { ...json, origin: "https://app.example" },
      body: SYNC_BODY,
    });
    expect(on.headers["Access-Control-Allow-Origin"]).toBe("https://app.example");
    expect(on.headers["Access-Control-Expose-Headers"]).toContain("X-Mateu-Build");
  });

  test("an unexpected error is the generic text with a reference", async () => {
    const out = await mateu().handle({
      method: "POST",
      path: "/mateu/v3/sync/hello",
      headers: json,
      body: JSON.stringify({ route: "/hello", actionId: "explode", serverSideType: "HelloForm", componentState: {} }),
    });
    const body = JSON.parse(String(out.body));
    expect(body.messages[0].title).toBe("Something went wrong");
    expect(body.messages[0].text).toMatch(/^An unexpected error occurred\. Reference: /);
    expect(String(out.body)).not.toContain("db-01");
  });

  test("an unknown action is 403", async () => {
    const out = await mateu().handle({
      method: "POST",
      path: "/mateu/v3/sync/hello",
      headers: json,
      body: JSON.stringify({ route: "/hello", actionId: "nope", serverSideType: "HelloForm", componentState: {} }),
    });
    expect(out.status).toBe(403);
    expect(JSON.parse(String(out.body)).messages[0].text).toBe("Forbidden");
  });

  test("the SSE endpoint answers one data event", async () => {
    const out = await mateu().handle({ method: "POST", path: "/mateu/v3/sse/hello", headers: json, body: SYNC_BODY });
    expect(out.headers["Content-Type"]).toContain("text/event-stream");
    expect(String(out.body)).toMatch(/^data: \{.*\}\n\n$/s);
  });

  test("without a renderer a browser at the mount gets the API hint (404)", async () => {
    const out = await mateu().handle({ method: "GET", path: "/", headers: { accept: "text/html" } });
    expect(out.status).toBe(404);
    expect(String(out.body)).toContain("This server answers the Mateu API");
  });

  test("serves the renderer page, its assets gzipped, and never the deployable page", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-ui-"));
    writeFileSync(
      join(dir, "_index.html"),
      "<html><head><title>AQUIELTITULODELAPAGINA</title><!-- AQUIFAVICON --></head><body><!-- AQUIUI --><div>x</div><!-- HASTAAQUIUI --></body></html>",
    );
    writeFileSync(join(dir, "index.html"), "<html>cdn</html>");
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "app.js"), "console.log('x');".repeat(200));
    const m = mateu({ ui: dir, title: "Shop" });
    const pageOut = await m.handle({ method: "GET", path: "/orders/7", headers: { accept: "text/html" } });
    expect(pageOut.status).toBe(200);
    expect(String(pageOut.body)).toContain('<mateu-ui baseUrl="" pathPrefix=""');
    expect(String(pageOut.body)).toContain("<title>Shop</title>");
    expect(String(pageOut.body)).not.toContain("AQUI");
    const asset = await m.handle({ method: "GET", path: "/assets/app.js", headers: { "accept-encoding": "gzip" } });
    expect(asset.headers["Content-Encoding"]).toBe("gzip");
    expect(gunzipSync(asset.body as Uint8Array).toString()).toContain("console.log");
    const again = await m.handle({ method: "GET", path: "/assets/app.js", headers: { "accept-encoding": "gzip", "if-none-match": asset.headers["ETag"]! } });
    expect(again.status).toBe(304);
    expect((await m.handle({ method: "GET", path: "/index.html", headers: {} })).status).toBe(404);
  });

  test("the caller identity is the host's, never decoded from a token", async () => {
    const out = await mateu().handle({
      method: "POST",
      path: "/mateu/v3/sync/hello",
      headers: { ...json, authorization: "Bearer eyJhbGciOiJub25lIn0.eyJyb2xlcyI6WyJhZG1pbiJdfQ." },
      body: SYNC_BODY,
    });
    expect(out.status).toBe(200);
  });
});
