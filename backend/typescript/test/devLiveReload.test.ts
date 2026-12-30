// Development mode (live reload): off by default; on, a changed spec is served and announced.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { createMateu, type MateuHttp } from "../src/http/server.js";
import { ui } from "../src/index.js";

@ui("home")
class Home {}

const dir = mkdtempSync(join(tmpdir(), "mateu-dev-"));
const page = (text: string) => writeFileSync(join(dir, "hello.yaml"), `layout:\n  type: VerticalLayout\n  content:\n    - {type: Text, text: ${text}}\n`);
page("first");
writeFileSync(join(dir, "routes.yaml"), "routes:\n  - {route: hello, layout: hello.yaml}\n");
const made: MateuHttp[] = [];
const http = (options: Parameters<typeof createMateu>[1] = {}) => {
  const mateu = createMateu([Home], { specsDirectory: dir, logger: { warn() {}, error() {}, info() {} } as never, ...options });
  made.push(mateu);
  return mateu;
};
afterAll(() => {
  made.forEach((m) => m.close());
  rmSync(dir, { recursive: true, force: true });
});

const get = (mateu: MateuHttp, path: string, method = "GET") => mateu.handle({ method, path, headers: {} });
const render = async (mateu: MateuHttp) =>
  String((await mateu.handle({ method: "POST", path: "/mateu/v3/sync/hello", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/hello", consumedRoute: "" }) })).body);

describe("live reload", () => {
  test("off by default: no endpoints, not announced", async () => {
    const mateu = http();
    expect((await get(mateu, "/mateu/dev/events")).status).toBe(404);
    expect((await get(mateu, "/mateu/dev/reload", "POST")).status).toBe(404);
    expect(String((await get(mateu, "/mateu/v3/manifest")).body)).not.toContain("devEvents");
  });

  test("on: hello, a changed spec is announced and served", async () => {
    const mateu = http({ liveReload: true });
    expect(String((await get(mateu, "/mateu/v3/manifest")).body)).toContain('"devEvents":"/mateu/dev/events"');
    expect(await render(mateu)).toContain("first");
    const stream = ((await get(mateu, "/mateu/dev/events")).body as AsyncIterable<string>)[Symbol.asyncIterator]();
    expect(String((await stream.next()).value)).toContain('"type":"hello","bootId"');
    page("second version");
    const changed = String((await stream.next()).value);
    expect(changed).toContain('"type":"specs-changed","files":["specs/ui/hello.yaml"],"scope":"page"');
    expect(await render(mateu)).toContain("second version");
    expect((await get(mateu, "/mateu/dev/reload?scope=app", "POST")).status).toBe(204);
    expect(String((await stream.next()).value)).toContain('{"type":"reload","scope":"app"}');
    await stream.return?.();
  });
});
