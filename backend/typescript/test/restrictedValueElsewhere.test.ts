// restrictedValueNowhere for the shapes with a harness of their own: a collection and its detail, and a page
// whose YAML layout says who sees each field (Java's RestrictedValueElsewhereSyncTest).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { dispatchTool } from "../src/core/mcp.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { AutoEditableView, button, CollectionDetail, Crud, Drawer, EmbeddedView, eyesOnly, listToolbarButton, LongTask, lookup, Message, step, subresource, ui, Wizard } from "../src/index.js";

const found = (text: string, depth = 0): string[] => [
  ...(text.match(/HUSH-[a-z-]+/g) ?? []),
  ...(depth < 4 ? (text.match(/[A-Za-z0-9+/_-]{12,}/g) ?? []).flatMap((t) => found(Buffer.from(t, "base64url").toString("utf8"), depth + 1)) : []),
];

class Row {
  name = "OPEN-NAME";
  @eyesOnly({ roles: ["boss"] }) text = "HUSH-text";
  @lookup() @eyesOnly({ roles: ["boss"] }) ref = "HUSH-ref";
}

@ui("/rv-collection")
class Collection extends CollectionDetail<Row> {
  @eyesOnly({ roles: ["boss"] }) own = "HUSH-own";
  rows(): Row[] {
    return [new Row()];
  }
  idOf(): string {
    return "1";
  }
  titleOf(row: Row): string {
    return row.name;
  }
  detail(row: Row) {
    return new EmbeddedView(row);
  }
}

@ui("/rv-long")
class Long {
  name = "OPEN-NAME";
  @button() work(): unknown {
    return LongTask.create("OPEN-WORK").run(function* (p) {
      yield p.step("OPEN-STEP");
      yield new EmbeddedView(new Row());
      yield new Row();
    });
  }
}

@ui("/rv-steps")
class Steps extends Wizard {
  @step(1) email = "OPEN-EMAIL";
  @step(1) @eyesOnly({ roles: ["boss"] }) own = "HUSH-own";
  @step(2) plan = "OPEN-PLAN";
  @step(2) @lookup() @eyesOnly({ roles: ["boss"] }) next = "HUSH-lookup";
  @step(3) last = "OPEN-LAST";
  override complete(): unknown {
    return new Message("done");
  }
}

class Note {
  note = "OPEN-NOTE";
}
let askedAbout: string[] = [];

@ui("/rv-card")
class Card extends AutoEditableView<Note> {
  about = "";
  load(): Note {
    askedAbout.push(this.about);
    return new Note();
  }
  persist(): void {
    askedAbout.push(this.about);
  }
}

@ui("/rv-desk")
class Desk {
  name = "OPEN-NAME";
  @eyesOnly({ roles: ["boss"] }) own = "HUSH-own";
  @subresource(Card, { context: ["about=own"] }) card: Card | null = null;
}

/** What a view's task streams of itself: as it is, and inside a drawer. */
const itself = (view: object): unknown =>
  LongTask.create("OPEN-WORK").run(function* (p) {
    yield p.step("OPEN-STEP");
    yield view;
    yield new Drawer({ headerTitle: "OPEN-DRAWER", content: new EmbeddedView(view) });
  });

@ui("/rv-live-list")
class LiveList extends Crud(Row) {
  about = "";
  fetch(): Row[] {
    return [new Row()];
  }
  get(): Row {
    return new Row();
  }
  save(): void {}
  delete(): void {}
  @listToolbarButton() work(): unknown {
    askedAbout.push(this.about);
    return itself(this);
  }
}

@ui("/rv-live-card")
class LiveCard extends AutoEditableView<Note> {
  about = "";
  load(): Note {
    return new Note();
  }
  persist(): void {}
  @button() work(): unknown {
    askedAbout.push(this.about);
    return itself(this);
  }
}

@ui("/rv-live")
class Live {
  name = "OPEN-NAME";
  @eyesOnly({ roles: ["boss"] }) own = "HUSH-own";
  @subresource(LiveList, { context: ["about=own"] }) list: LiveList | null = null;
  @subresource(LiveCard, { context: ["about=own"] }) card: LiveCard | null = null;
}

const dir = mkdtempSync(join(tmpdir(), "restricted-elsewhere-"));
writeFileSync(join(dir, "routes.yaml"), `type: Routes\nroutes:\n  - route: rv-bound\n    layout: bound.yaml\n    state: {open: OPEN-NAME, text: HUSH-text, ref: HUSH-ref, a: HUSH-a, b: HUSH-b, c: HUSH-c, d: HUSH-d}\n`);
writeFileSync(
  join(dir, "bound.yaml"),
  "layout:\n  type: VerticalLayout\n  content:\n" +
    ["type: FormField, id: open, label: Open, dataType: string",
      "type: FormField, id: text, label: Text, dataType: string, eyesOnly: boss", "type: FormField, id: ref, label: Ref, dataType: string, eyesOnly: boss",
      "type: FormField, id: a, label: A, dataType: string, eyesOnly: [boss, chief]",
      "type: FormField, id: b, label: B, dataType: string, access: {roles: boss}",
      "type: FormField, id: c, label: C, dataType: string, access: boss",
      "type: Card, content: {type: FormField, id: d, label: D, dataType: string, eyesOnly: {roles: [boss]}}",
      'type: Text, text: HUSH-words, access: boss']
      .map((n) => `    - {${n}}\n`)
      .join(""),
);
const handler = createSyncHandler(new MateuRegistry([Collection, Row, Long, Steps, Card, Desk, LiveList, LiveCard, Live]), { specsDirectory: dir } as never);

const call = async (cls: Function | undefined, route: string, actionId: string, role: string): Promise<string> =>
  JSON.stringify(
    await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
      handler.handle({ route, serverSideType: cls && typeName(cls), actionId, componentState: {}, parameters: { id: "1", _clickedRow: { id: "1" } } } as never),
    ).catch((e: unknown) => String(e)),
  );

test.each([
  [Collection, "/rv-collection", ""], [Collection, "/rv-collection", "search"], [Collection, "/rv-collection", "view"],
  [undefined, "/rv-bound", ""],
] as const)("no answer carries what the caller may not read: %o %s %s", async (cls, route, action) => {
  const answer = await call(cls, route, action, "clerk");
  expect(answer).not.toMatch(/Forbidden|went wrong/);
  expect(found(answer), answer).toEqual([]);
});

test("who may read them gets them", async () => {
  expect(found(await call(Collection, "/rv-collection", "view", "boss"))).toContain("HUSH-text");
  const shown = found(await call(undefined, "/rv-bound", "", "boss"));
  for (const value of ["ref", "a", "b", "c", "d", "words"]) expect(shown).toContain("HUSH-" + value);
});

test("a page whose layout is for others is refused", async () => {
  writeFileSync(join(dir, "routes.yaml"), `type: Routes\nroutes:\n  - route: rv-theirs\n    layout: theirs.yaml\n`);
  writeFileSync(join(dir, "theirs.yaml"), "layout:\n  type: VerticalLayout\n  access: boss\n  content:\n    - {type: Text, text: HUSH-words}\n");
  const theirs = createSyncHandler(new MateuRegistry([Row]), { specsDirectory: dir } as never);
  const open = (role: string) => withRequest({ identity: { name: "ann", roles: [role] } }, () => theirs.handle({ route: "/rv-theirs", componentState: {} } as never));
  await expect(open("clerk")).rejects.toThrow("route refused");
  expect(JSON.stringify(await open("boss"))).toContain("HUSH-words");
});

test.each(["clerk", "boss"])("a wizard carries them neither forward nor back, for the %s", async (role) => {
  let state: Record<string, unknown> = {};
  for (const [actionId, shows] of [["", "OPEN-EMAIL"], ["next", "OPEN-PLAN"], ["next", "OPEN-LAST"], ["back", "OPEN-PLAN"], ["back", "OPEN-EMAIL"]]) {
    const inc = (await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
      handler.handle({ route: "/rv-steps", serverSideType: typeName(Steps), actionId, componentState: state } as never),
    )) as { fragments: { state: Record<string, unknown> }[] };
    const answer = JSON.stringify(inc);
    expect(answer).toContain(shows);
    if (role === "clerk") expect(found(answer), answer).toEqual([]);
    state = JSON.parse(answer).fragments.at(-1).state;
  }
});

test.each(["clerk", "boss"])("what streams carries them no more than an answer, for the %s", async (role) => {
  const streams: AsyncGenerator<unknown>[] = [];
  const context = { identity: { name: "ann", roles: [role] }, pendingStreams: streams } as never;
  const answer = await withRequest(context, async () => {
    let said = JSON.stringify(await handler.handle({ route: "/rv-long", serverSideType: typeName(Long), actionId: "work", componentState: {} } as never));
    for (const stream of streams) for await (const piece of stream) said += JSON.stringify(piece);
    return said;
  });
  expect(answer).toContain("OPEN-STEP");
  if (role === "clerk") expect(found(answer), answer).toEqual([]);
  else expect(found(answer)).toContain("HUSH-text");
});

type Node = Record<string, unknown>;
const servedIn = (node: unknown, type: Function): Node | undefined => {
  if (!node || typeof node !== "object") return undefined;
  if ((node as Node)["serverSideType"] === typeName(type) && (node as Node)["initialData"]) return node as Node;
  return Object.values(node).map((n) => servedIn(n, type)).find(Boolean);
};

test.each(["clerk", "boss"].flatMap((role) => ["", "edit", "cancel-edit", "save"].map((action) => [role, action] as const)))(
  "a view works with what its page gave it and does not say it, for the %s: %s",
  async (role, actionId) => {
    const ask = async (rq: Node) => JSON.stringify(await withRequest({ identity: { name: "ann", roles: [role] } }, () => handler.handle(rq as never)));
    const drawn = await ask({ route: "/rv-desk", componentState: {} });
    const card = servedIn(JSON.parse(drawn), Card)!;
    askedAbout = [];
    const answer = await ask({ route: card["route"], serverSideType: typeName(Card), actionId, componentState: card["initialData"] });
    expect(askedAbout.at(-1), answer).toBe("HUSH-own");
    if (role === "clerk") expect(found(drawn + answer), answer).toEqual([]);
  },
);

// Every way a view's state leaves this server, and what holds it to the rule:
// - the answer to a request (a page, an action, a partial answer, a record, a list or a view a page embeds, a
//   wizard's step): SyncHandler.handle → restrictedValueNowhere, and this file;
// - what an agent reads (MCP): the same handle → "what an agent reads";
// - what a task streams once its request is over: pageScope.later → "what streams", "what a view streams of itself";
// - live updates, presence, the agent's channel: messages the application or the framework writes, no view's
//   state: not covered here.
// There is no offline queue, no exported bundle and no page a wizard's task leads to in this backend.

/** The answer and what its task streams, drawn as the SSE endpoint has it drawn: once the request is over. */
const streamed = async (role: string, rq: Node): Promise<string> => {
  const streams: AsyncGenerator<unknown>[] = [];
  let said = JSON.stringify(await withRequest({ identity: { name: "ann", roles: [role] }, pendingStreams: streams } as never, () => handler.handle(rq as never)));
  expect(streams).not.toEqual([]);
  for (const stream of streams) for await (const piece of stream) said += "\n" + JSON.stringify(piece);
  return said;
};

test.each(["clerk", "boss"].flatMap((role) => [[role, LiveList, "action-on-row-work"], [role, LiveCard, "work"]] as [string, Function, string][]))(
  "what a view streams of itself does not say what its page gave it, for the %s: %s",
  async (role, type, actionId) => {
    const drawn = await withRequest({ identity: { name: "ann", roles: [role] } }, () => handler.handle({ route: "/rv-live", componentState: {} } as never));
    const view = servedIn(JSON.parse(JSON.stringify(drawn)), type)!;
    askedAbout = [];
    const answer = await streamed(role, { route: view["route"], serverSideType: typeName(type), actionId, componentState: view["initialData"] });
    expect(askedAbout).toEqual(["HUSH-own"]);
    expect(answer).toContain("OPEN-DRAWER");
    if (role === "clerk") expect(found(answer), answer).toEqual([]);
    else if (type === LiveList) expect(found(answer), answer).toContain("HUSH-own");
  },
);

test.each(["clerk", "boss"])("what an agent reads carries them no more than an answer, for the %s", async (role) => {
  const sync = async (route: string, actionId: string, componentState?: Node | null, parameters?: Node | null) =>
    JSON.parse(JSON.stringify(await withRequest({ identity: { name: "ann", roles: [role] } }, () => handler.handle({ route, actionId, componentState: componentState ?? {}, parameters: parameters ?? {} } as never))));
  const answer = JSON.stringify([
    await dispatchTool("mateu_describe_screen", { route: "rv-desk" }, sync as never),
    await dispatchTool("mateu_run_action", { route: "rv-steps", action_id: "next" }, sync as never),
  ]);
  expect(answer).toContain("OPEN");
  if (role === "clerk") expect(found(answer), answer).toEqual([]);
});
