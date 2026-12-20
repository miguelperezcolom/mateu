// A definition-only page is the file its ROUTE names, with the route's access: a spelling that
// reaches another file (dot segments), a file outside specs/ui, or a catalogue (routes.yaml,
// sources.yaml and its headers, an environment) is never served as a page. Java's
// YamlUidlLoader.hasUnsafeSegments / guardIn; .NET's and Python's J1.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { hasUnsafeSegments } from "../src/core/yaml.js";

const root = mkdtempSync(join(tmpdir(), "mateu-yaml-safety-"));
const specs = join(root, "specs", "ui");
mkdirSync(join(specs, "environments"), { recursive: true });
const page = (text: string) => `type: VerticalLayout\ncontent:\n  - type: Text\n    text: ${text}\n`;
writeFileSync(join(specs, "routes.yaml"), "routes:\n  - route: /admin\n    layout: admin.yaml\n    access:\n      roles: [admin]\n  - route: /hello\n    layout: hello.yaml\n");
writeFileSync(join(specs, "admin.yaml"), page("TOP-SECRET-ADMIN"));
writeFileSync(join(specs, "hello.yaml"), page("hello"));
writeFileSync(join(specs, "conventional.yaml"), page("by-convention"));
writeFileSync(join(specs, "sources.yaml"), "sources:\n  - name: crm\n    url: https://crm.internal/api\n    proxy: true\n    headers:\n      Authorization: Bearer SECRET-TOKEN-123\n");
writeFileSync(join(specs, "environments", "prod.yaml"), "type: Environment\nsources:\n  crm:\n    headers:\n      X-Api-Key: PROD-KEY-999\n");
writeFileSync(join(root, "outside.yaml"), page("OUTSIDE-FILE"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const handler = createSyncHandler(new MateuRegistry([]), { specsDirectory: specs, logger: { warn() {}, error() {}, info() {} } as never });
const load = (route: string, identity: CallerIdentity | null = null) => withRequest({ identity }, () => handler.handle({ route, consumedRoute: "" }));

describe("a definition-only page is the file its route names", () => {
  test("the route's access: holds, and the authorized caller gets the page", async () => {
    await expect(load("/admin")).rejects.toThrow(/refused/);
    expect(JSON.stringify(await load("/admin", { roles: ["admin"] }))).toContain("TOP-SECRET-ADMIN");
    expect(JSON.stringify(await load("/hello"))).toContain("hello");
    expect(JSON.stringify(await load("/conventional"))).toContain("by-convention");
  });

  test.each(["/hello/../admin", "/./admin", "/x/%2e%2e/admin", "/x/..%2Fadmin", "/hello\\..\\admin", "/../outside", "/../../outside"])(
    "a dot segment or a backslash is refused: %s",
    async (route) => {
      await expect(load(route)).rejects.toThrow(/not allowed/);
    },
  );

  test.each(["/routes", "/sources", "/environments/prod"])("a catalogue is no page: %s", async (route) => {
    const answer = JSON.stringify(await load(route));
    expect(answer).toContain("Route not found");
    expect(answer).not.toContain("SECRET-TOKEN-123");
    expect(answer).not.toContain("PROD-KEY-999");
    expect(answer).not.toContain("admin.yaml");
  });

  test("hasUnsafeSegments reads the path only, like Java's", () => {
    expect(hasUnsafeSegments("/a/b?x=../y")).toBe(false);
    expect(hasUnsafeSegments("/a/..b/c")).toBe(false);
    expect(hasUnsafeSegments("/a/%2E%2E/c")).toBe(true);
    expect(hasUnsafeSegments(null)).toBe(false);
  });
});
