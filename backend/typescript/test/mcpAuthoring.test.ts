// The TypeScript side of conformance/mcp/authoring.json — the MCP authoring contract the Java
// reference generates and every implementation pins: the tool list (byte for byte), the resource
// list, the validation reports, the preview of a sample page, the component list and the component
// schemas. A port that disagrees is fixed; the corpus is never regenerated to match it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { listComponents, schemaOf } from "../src/core/authoring/schemas.js";
import { RESOURCES, RESOURCES_DIRECTORY } from "../src/core/authoring/resources.js";
import { specsSchema } from "../src/core/authoring/resources.js";
import { contextOf, UidlValidator } from "../src/core/authoring/validator.js";
import { createSyncHandler } from "../src/core/handler.js";
import { dispatchTool, handleJsonRpc, mcpTools, type SyncFn } from "../src/core/mcp.js";
import { MateuRegistry } from "../src/core/registry.js";
import { title, ui, UserFacingException } from "../src/index.js";

type Json = Record<string, any>;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const CORPUS_FILE = resolve(REPO, "conformance/mcp/authoring.json");
const CORPUS: Json = existsSync(CORPUS_FILE) ? JSON.parse(readFileSync(CORPUS_FILE, "utf8")) : {};

@ui("mcp-authoring-home")
@title("Authoring home")
class AuthoringHome {}

const handler = createSyncHandler(new MateuRegistry([AuthoringHome]));
export const syncFn: SyncFn = async (route, actionId, componentState, parameters) =>
  JSON.parse(JSON.stringify(await handler.handle({ route: route ?? "", actionId: actionId ?? "", componentState: componentState ?? {}, parameters: parameters ?? {} })));

const rpc = async (...args: Parameters<typeof handleJsonRpc>): Promise<any> => handleJsonRpc(...args);

function normalized(report: Json): Json {
  for (const issue of report["errors"]) {
    if (issue["code"] === "yaml_syntax") for (const key of ["message", "line", "column"]) delete issue[key];
  }
  return report;
}

const validator = new UidlValidator(specsSchema());

describe.skipIf(!existsSync(CORPUS_FILE))("MCP authoring corpus", () => {
  test("the tool list is the corpus byte for byte", () => {
    expect(JSON.stringify(mcpTools(false))).toBe(JSON.stringify(CORPUS["tools"]));
    expect(JSON.stringify(mcpTools(true).slice(CORPUS["tools"].length))).toBe(JSON.stringify(CORPUS["devTools"]));
  });

  test("tools/list over JSON-RPC follows dev mode", async () => {
    expect((await rpc({ id: 1, method: "tools/list" }, syncFn))!["result"]["tools"]).toEqual(CORPUS["tools"]);
    expect((await rpc({ id: 1, method: "tools/list" }, syncFn, { devMode: true }))!["result"]["tools"]).toEqual([...CORPUS["tools"], ...CORPUS["devTools"]]);
  });

  test("the resource list is the corpus byte for byte", async () => {
    const listed = (await rpc({ id: 1, method: "resources/list" }, syncFn))!["result"]["resources"];
    expect(JSON.stringify(listed)).toBe(JSON.stringify(CORPUS["resources"]));
  });

  test.each((CORPUS["validate"] ?? []) as Json[])("validate $name", (kase) => {
    const report = normalized(validator.validate(kase["yaml"], kase["context"] ? contextOf(kase["context"]) : {}) as unknown as Json);
    expect(report).toEqual(kase["expected"]);
    expect(JSON.stringify(report)).toBe(JSON.stringify(kase["expected"]));
  });

  test.each((CORPUS["preview"] ?? []) as Json[])("preview $name", async (kase) => {
    const preview = (await dispatchTool("mateu_preview_uidl", { yaml: kase["yaml"] }, syncFn)) as Json;
    const screen = preview["screen"] ?? {};
    expect({ rendered: preview["rendered"], fields: screen["fields"], actions: screen["actions"], validation: preview["validation"] }).toEqual(kase["expected"]);
  });

  test.each((CORPUS["listComponents"] ?? []) as Json[])("list components %#", (kase) => {
    const listed = listComponents(kase["query"]);
    if ("expectedCount" in kase) {
      expect(listed["count"]).toBe(kase["expectedCount"]);
      expect((listed["components"] as unknown[]).length).toBe(kase["expectedCount"]);
    } else expect(listed).toEqual(kase["expected"]);
  });

  test.each((CORPUS["componentSchemas"] ?? []) as Json[])("component schema $type", (kase) => {
    if ("expectedError" in kase) {
      expect(() => schemaOf(kase["type"])).toThrow(UserFacingException);
      expect(() => schemaOf(kase["type"])).toThrow(kase["expectedError"]);
    } else expect(schemaOf(kase["type"])).toEqual(kase["expected"]);
  });

  test("component schemas over the tool call", async () => {
    for (const kase of CORPUS["componentSchemas"] as Json[]) {
      const r = (await rpc({ id: 3, method: "tools/call", params: { name: "mateu_get_component_schema", arguments: { type: kase["type"] } } }, syncFn))!["result"];
      const text = r["content"][0]["text"];
      if ("expectedError" in kase) {
        expect(r["isError"]).toBe(true);
        expect(text).toBe("Error: " + kase["expectedError"]);
      } else {
        expect(r["isError"]).toBeUndefined();
        expect(JSON.parse(text)).toEqual(kase["expected"]);
      }
    }
  });
});

describe("authoring resources", () => {
  test.each(RESOURCES.map((r) => r.file))("%s is a byte-equal copy of backend/shared/uidl", (file) => {
    const source = resolve(REPO, "backend/shared/uidl", file);
    if (!existsSync(source)) return;
    expect(readFileSync(new URL(file, RESOURCES_DIRECTORY)).equals(readFileSync(source))).toBe(true);
  });

  test("resources/read answers the file, an unknown uri a -32002", async () => {
    const r = (await rpc({ id: 1, method: "resources/read", params: { uri: "mateu://guide" } }, syncFn))!;
    expect(r["result"]["contents"][0]["text"]).toContain("Mateu");
    expect((await rpc({ id: 2, method: "resources/read", params: { uri: "mateu://x" } }, syncFn))!["error"]).toEqual({ code: -32002, message: "Resource not found: mateu://x" });
    expect((await rpc({ id: 3, method: "resources/read", params: {} }, syncFn))!["error"]).toEqual({ code: -32602, message: "Invalid params: uri is required" });
  });

  test("the protocol answers", async () => {
    expect((await rpc({ id: 1, method: "initialize" }, syncFn))!["result"]).toEqual({
      protocolVersion: "2024-11-05",
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: "mateu-mcp", version: "0.1.0" },
    });
    expect(await rpc({ method: "notifications/initialized" }, syncFn)).toBeNull();
    expect((await rpc([], syncFn))!["error"]).toEqual({ code: -32600, message: "Invalid Request" });
    expect((await rpc({ id: 9, method: "nope" }, syncFn))!["error"]).toEqual({ code: -32601, message: "Method not found: nope" });
    const unknown = (await rpc({ id: 4, method: "tools/call", params: { name: "x" } }, syncFn))!["result"];
    expect(unknown).toEqual({ isError: true, content: [{ type: "text", text: "Error: Unknown tool: x" }] });
  });

  test("describe_screen projects the home", async () => {
    const screen = (await dispatchTool("mateu_describe_screen", { route: "mcp-authoring-home" }, syncFn)) as Json;
    expect(screen["title"]).toBe("Authoring home");
  });
});
