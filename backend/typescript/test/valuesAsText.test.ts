// What the caller may not read is not in a text either: the recap of a wizard, a grid a page fills by hand, an object
// given to a component or to a command, what the
// MCP tools answer.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { button, Component, Crud, Dialog, eyesOnly, FormField, MicroFrontend, pageAvatar, pageHeader, UICommand, Grid, MateuHttp, step, ui, VerticalLayout, Wizard, wizardLayout } from "../src/index.js";
import { serve } from "./support/savedServer.js";

class TextHeld { open = "SAID"; @eyesOnly({ roles: ["boss"] }) own = "HUSH-in"; }

@ui("/text-wizard")
@wizardLayout("accumulative")
class TextWizard extends Wizard {
  @step(1) name = "NAME";
  @step(1) @eyesOnly({ roles: ["boss"] }) own = "HUSH-7";
  @step(2) two = "TWO";
}

@ui("/text-page")
class TextPage {
  grid = new Grid({ content: [], page: { content: [new TextHeld()] as never, totalElements: 1 } });
}

const custom = (props: object) => Object.assign(Object.create(Component.prototype), { wireType: "CustomComponent", name: "x-part", props }) as Component;

@ui("/text-parts")
class TextParts {
  box = new VerticalLayout({ content: [custom({ it: new TextHeld() })] } as never);
  field = new FormField({ fieldId: "f", dataType: "string", label: "F", initialValue: new TextHeld() } as never);
  remote = new MicroFrontend({ baseUrl: "/r", route: "/x", appState: { it: new TextHeld() } } as never);
  @pageAvatar() avatar: unknown = new TextHeld();
  @pageHeader() header: unknown = new TextHeld();
  @button() tell() {
    return [new UICommand("DispatchEvent", { eventName: "told", detail: { it: new TextHeld() } }), new Dialog({ headerTitle: "D", content: custom({ it: [new TextHeld()] }) } as never)];
  }
}

@ui("/text-blocks")
class TextBlocks {
  held = new TextHeld();
  avatar() { return new TextHeld(); }
  header() { return [new TextHeld(), custom({ it: new TextHeld() })]; }
  footer() { return [new TextHeld()]; }
}

test.each([
  ["TextBlocks", "/text-blocks", "", {}, ["SAID", "x-part"]],
  ["TextParts", "/text-parts", "", {}, ["SAID", "x-part"]],
  ["TextParts", "/text-parts", "tell", {}, ["SAID", "told", "x-part"]],
  ["TextWizard", "/text-wizard", "next", { __step: 1, name: "NAME" }, ["NAME", "Previous answers"]],
  ["TextPage", "/text-page", "", {}, ["SAID"]],
] as const)("a text does not say what is hidden: %s", async (type, route, action, state, shown) => {
  const ask = serve([TextWizard, TextPage, TextParts, TextBlocks, TextHeld], {}, {}, type);
  const [staff, boss] = [JSON.stringify(await ask("staff", route, action, state)), JSON.stringify(await ask("boss", route, action, state))];
  expect(staff).not.toContain("HUSH");
  expect(boss).toContain("HUSH");
  for (const text of shown) expect(staff).toContain(text);
});

class TextStay { id = "1"; name = "SAID"; @eyesOnly({ roles: ["boss"] }) own = "HUSH-9"; filed = "HUSH-file"; held = new TextHeld(); }

@ui("/text-stays")
class TextStays extends Crud(TextStay) {
  fetch() { return [new TextStay()]; }
  get() { return new TextStay(); }
  save() {}
  delete() {}
}

const FILE = `viewModel: TextStay
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: name, dataType: string}
    - {type: FormField, id: filed, dataType: string, eyesOnly: {roles: [boss]}}
`;

test.each([
  ["mateu_describe_screen", { route: "text-stays/1" }],
  ["mateu_describe_screen", { route: "text-stays/1/edit" }],
  ["mateu_search", { route: "text-stays" }],
  ["mateu_search", { route: "text-stays", searchText: "SAID" }],
  ["mateu_run_action", { route: "text-wizard", actionId: "next", componentState: { __step: 1, name: "NAME" } }],
])("the MCP tools: %s %j", async (name, args) => {
  const dir = mkdtempSync(join(tmpdir(), "text-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "text-stay.yaml"), FILE);
  const http = new MateuHttp([TextStays, TextStay, TextHeld, TextWizard] as never, { uploadsSecret: "s3cret", specsDirectory: dir, mcp: true, logger: { error: () => {}, warn: () => {} } } as never);
  const ask = async (role: string): Promise<string> => {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
    const r = await http.handle({ method: "POST", path: "/mateu/mcp", headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(body)), principal: { name: role, roles: [role] } } as never);
    return typeof (r as { body: unknown }).body === "string" ? (r as unknown as { body: string }).body : Buffer.from((r as { body: Uint8Array }).body).toString();
  };
  const [staff, boss] = [await ask("staff"), await ask("boss")];
  expect(staff).not.toContain("HUSH");
  expect(staff).not.toContain("isError");
  expect(boss).toContain("HUSH");
});
