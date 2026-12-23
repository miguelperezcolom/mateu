// The TypeScript half of `conformance/lists-in-tabs/page-parent.json`: the address decides whose list a
// page embeds, so a check on the address and a check on the page's field see the parent the list answers
// for. Java, .NET and Python walk the same cases.
import { readFileSync } from "node:fs";
import { beforeEach, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, Crud, MateuForbiddenException, readOnly, RouteEntrySupplier, subresource, typeName, ui, viewToolbarButton, type RouteEntry } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/page-parent.json", import.meta.url), "utf8")) as J;
const store: (string | null)[][] = [];
const seen: (string | null)[] = [];

class Row {
  id = "r1";
}
@ui("/parent/rows")
class Rows extends Crud(Row) {
  parentId: string | null = null;
  ownerId: string | null = null;
  fetch(): Row[] {
    store.push([this.parentId, this.ownerId]);
    return [new Row()];
  }
  get(): Row {
    return new Row();
  }
  save(): void {}
  delete(): void {}
}
const context = { context: ["parentId", "ownerId"] };

class Loads {
  @readOnly() parentId: string | null = null;
  @readOnly() ownerId: string | null = null;
  @subresource(Rows, context) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
    this.ownerId = `owner-of-${this.parentId}`;
  }
}
class LoadsIfEmpty {
  @readOnly() parentId: string | null = null;
  @readOnly() ownerId: string | null = null;
  @subresource(Rows, context) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
    this.ownerId ??= `owner-of-${this.parentId}`;
  }
}
class Initial {
  @readOnly() parentId: string | null = null;
  @readOnly() ownerId = "me";
  @subresource(Rows, context) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
  }
}
const signedIn = (): string => "ana";
class Mine {
  @readOnly() parentId = "";
  @readOnly() ownerId = "";
  @subresource(Rows, { context: ["parentId", "ownerId"] }) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
    this.ownerId ||= signedIn();
  }
}
class Opened {
  @readOnly() parentId = "";
  @readOnly() ownerId = "";
  @subresource(Rows, { context: ["parentId", "ownerId"] }) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
    if (!this.ownerId) throw new Error("no owner to load");
  }
}
class Unset {
  @readOnly() parentId: string | null = null;
  @readOnly() ownerId: string | null = null;
  @subresource(Rows, context) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
  }
}
class Typed {
  parentId: string | null = null;
  ownerId: string | null = null;
  @subresource(Rows, context) rows: Rows | null = null;
  onHydrated(): void {
    seen.push(this.parentId);
  }
}
class Moving {
  @readOnly() parentId: string | null = null;
  @readOnly() ownerId = "first";
  @subresource(Rows, context) rows: Rows | null = null;
  @button() next(): this {
    this.ownerId = "second";
    return this;
  }
}
class Rec {
  id = "7";
  parentId = "7";
  @subresource(Rows, { context: ["parentId"] }) rows: Rows | null = null;
}
@ui("/parent/records")
class Records extends Crud(Rec) {
  fetch(): Rec[] {
    return [new Rec()];
  }
  get(): Rec {
    return new Rec();
  }
  save(): void {}
  delete(): void {}
  @viewToolbarButton() touch(record: Rec): Rec {
    return record;
  }
}
const PAGES: Record<string, Function> = { loads: Loads, "loads-if-empty": LoadsIfEmpty, initial: Initial, unset: Unset, mine: Mine, opened: Opened, typed: Typed, moving: Moving };
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return Object.entries(PAGES).map(([name, cls]) => ({ route: `parent/${name}/:parentId`, viewModel: typeName(cls) }));
  }
}
const handler = createSyncHandler(new MateuRegistry([Rows, Records, Rec, ...Object.values(PAGES), Routes]), {});
beforeEach(() => {
  store.length = 0;
  seen.length = 0;
});

function all(tree: unknown, key: string, value: string): J[] {
  if (!tree || typeof tree !== "object") return [];
  const own = !Array.isArray(tree) && (tree as J)[key] === value ? [tree as J] : [];
  return [...own, ...Object.values(tree).flatMap((child) => all(child, key, value))];
}
const send = async (rq: J, query: Record<string, string> = {}): Promise<J> => JSON.parse(JSON.stringify(await withRequest({ query }, () => handler.handle({ parameters: {}, componentState: {}, ...structuredClone(rq) } as never)))) as J;
/** What the list's store is asked for when it searches with what the page gave it. */
async function asked(answer: J): Promise<(string | null)[]> {
  const island = all(answer, "serverSideType", typeName(Rows)).find((n) => n["initialData"]?.["_seal"])!;
  store.length = 0;
  await send({ route: island["route"], consumedRoute: "/parent/rows", serverSideType: typeName(Rows), actionId: "search", componentState: island["initialData"] });
  return store.at(-1)!;
}

for (const known of [false, true]) {
  test.each(SPEC["cases"] as J[])(`the list answers for the parent the address names (${known ? "typed load" : "load"}): $page $query $state`, async (c) => {
    const route = `/parent/${c["page"]}/A`;
    const rq = { route, consumedRoute: known ? route : "_empty", serverSideType: known ? typeName(PAGES[c["page"]]!) : undefined, componentState: c["state"] };
    if (c["refused"]) {
      await expect(send(rq, c["query"])).rejects.toThrow(MateuForbiddenException);
      return;
    }
    const answer = await send(rq, c["query"]);
    expect(new Set(seen)).toEqual(new Set([c["sees"]]));
    expect(await asked(answer)).toEqual([c["parent"], c["owner"]]);
  });
}

test("what the server set lasts, and cannot be changed by hand", async () => {
  const page = { route: "/parent/moving/A", consumedRoute: "/parent/moving/A", serverSideType: typeName(Moving) };
  const { second } = SPEC["moves"] as J;
  const drawn = await send(page);
  const moved = await send({ ...page, actionId: "next", componentState: drawn["fragments"][0]["state"] });
  expect(await asked(moved)).toEqual(["A", second]);
  const state = moved["fragments"][0]["state"] as J;
  expect(await asked(await send({ ...page, componentState: state }))).toEqual(["A", second]);
  expect(await asked(await send({ ...page, componentState: { ...state, ownerId: "B" } }))).toEqual(["A", second]);
  // the page's own seal is no use at another address
  expect((await asked(await send({ ...page, route: "/parent/moving/C", componentState: state })))[0]).toBe("C");
});

test("a record's button draws no list for another record's parent (the page is not drawn again here)", async () => {
  const answer = await send({ route: "/parent/records/7", consumedRoute: "/parent/records", serverSideType: typeName(Records), actionId: "action-on-view-touch", componentState: { id: "7", parentId: "8" } });
  expect(all(answer, "serverSideType", typeName(Rows))).toEqual([]);
});
