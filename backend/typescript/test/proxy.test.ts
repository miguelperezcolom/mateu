// The proxied leg (`__restfetch__`) against a real local HTTP server: catalogue resolution, the
// secret injected server-side only, bulk calls, the error answer and relative urls.
import { createServer, type IncomingMessage, type Server } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";

let server: Server;
let base = "";
const seen: { method: string; url: string; apiKey?: string; body: string }[] = [];

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", apiKey: req.headers["x-api-key"] as string | undefined, body });
      if (req.url?.startsWith("/fail")) {
        res.writeHead(422, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: "Name is taken", errors: [{ field: "name", message: "taken" }] }));
        return;
      }
      if (req.method === "DELETE") {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ items: [{ id: 1, name: "Ada" }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

function specs(): string {
  const dir = mkdtempSync(join(tmpdir(), "mateu-proxy-"));
  mkdirSync(join(dir, "environments"));
  writeFileSync(
    join(dir, "sources.yaml"),
    `sources:\n  - name: people\n    source: {url: "${base}/people?q=\${state.q}", itemsPath: items, proxy: true, headers: {X-Api-Key: "\${secret.PEOPLE_KEY}"}}\n`,
  );
  writeFileSync(join(dir, "routes.yaml"), "routes:\n  - route: people\n    layout: people.yaml\n");
  writeFileSync(
    join(dir, "people.yaml"),
    [
      "actions:",
      "  - id: removeAll",
      "    restAction:",
      "      forEachSelectedRow: true",
      "      source: {url: '/people/${state.id}', method: DELETE, proxy: true}",
      "  - id: create",
      "    restAction:",
      `      source: {url: '${base}/fail', method: POST, proxy: true, body: '{"name":"\${state.name}"}', headers: {Content-Type: application/json}}`,
      "layout:",
      "  type: VerticalLayout",
      "  content:",
      "    - type: Listing",
      "      id: people",
      "      rowsSource: {ref: people}",
      "      columns: [{type: GridColumn, id: name}]",
    ].join("\n"),
  );
  return dir;
}

const run = (handler: ReturnType<typeof createSyncHandler>, parameters: Record<string, unknown>, componentState: Record<string, unknown> = {}) =>
  withRequest({}, () => handler.handle({ route: "people", actionId: "__restfetch__", parameters, componentState }));

describe("__restfetch__", () => {
  test("the page advertises it and the answer names the catalogue entry without its headers", async () => {
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs() });
    const inc = await withRequest({}, () => handler.handle({ route: "people" }));
    const json = JSON.stringify(inc);
    expect(json).toContain('"id":"__restfetch__"');
    expect(json).toContain('"restSources"');
    expect(json).not.toContain("PEOPLE_KEY");
  });

  test("rows: the server calls the endpoint with the secret and the state, encoded", async () => {
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs(), secrets: (k) => (k === "PEOPLE_KEY" ? "s3cret" : undefined) });
    seen.length = 0;
    const inc = await run(handler, { _sourceKind: "rows", _sourceId: "people" }, { q: "a b" });
    expect(inc["appData"]).toEqual({ _restfetch: { items: [{ id: 1, name: "Ada" }] } });
    expect(seen[0]).toMatchObject({ method: "GET", url: "/people?q=a%20b", apiKey: "s3cret" });
  });

  test("bulk: once per selected row, a relative url against the self base url", async () => {
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs(), selfBaseUrl: base });
    seen.length = 0;
    const inc = await run(handler, { _sourceKind: "action", _sourceId: "removeAll", _forEachSelectedRow: true }, { crud_selected_items: [{ id: "1" }, { id: "2" }] });
    expect(inc["appData"]).toEqual({ _restfetch: {} });
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual(["DELETE /people/1", "DELETE /people/2"]);
  });

  test("a failed call answers what the service said, the body's values JSON-escaped", async () => {
    const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs() });
    seen.length = 0;
    const inc = await run(handler, { _sourceKind: "action", _sourceId: "create" }, { name: 'A "quoted" name' });
    expect(inc["appData"]).toEqual({ _restfetchError: { status: 422, message: "Request failed (HTTP 422)", detail: "Name is taken", fieldErrors: { name: "taken" } } });
    expect(seen[0]!.body).toBe('{"name":"A \\"quoted\\" name"}');
  });
});
