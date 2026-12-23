// The TypeScript half of the `places` and `children` of `conformance/lists-in-tabs/page-kinds.json`: every
// place a page can show a list × every kind of list keeps the parent the page gave it, and never answers for
// another, nor for none; and a child is saved under it.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import {
  button, Crud, Dialog, Drawer, EmbeddedView, Listing, MateuForbiddenException, RouteEntrySupplier, subresource, typeName, ui, VerticalLayout,
  type Component, type RouteEntry,
} from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/page-kinds.json", import.meta.url), "utf8")) as J;
const store: (string | null)[] = [];
const saved: string[] = [];

class Row {
  id = "r1";
}
class NoFilters {
  text = "";
}
class CrudOf extends Crud(Row) {
  parentId: string | null = null;
  fetch(): Row[] {
    store.push(this.parentId);
    return [new Row()];
  }
  get(): Row {
    store.push(this.parentId);
    return new Row();
  }
  save(): void {
    store.push(this.parentId);
  }
  delete(): void {}
}
class ListingOf extends Listing(Row, { filters: NoFilters }) {
  parentId: string | null = null;
  search(): Row[] {
    store.push(this.parentId);
    return [new Row()];
  }
}
@ui("/lists/crud")
class CrudAtHome extends CrudOf {}
class CrudHomeless extends CrudOf {}
@ui("/lists/listing")
class ListingAtHome extends ListingOf {}
class ListingHomeless extends ListingOf {}
const LISTS: Record<string, new () => { parentId: string | null }> = { crud: CrudAtHome, "crud-homeless": CrudHomeless, listing: ListingAtHome, "listing-homeless": ListingHomeless };

const of = <T extends { parentId: string | null }>(cls: new () => T, parentId: string | null): T => Object.assign(new cls(), { parentId });

/** The pages that show `List`, by place, and what they nest. */
function pagesOf(name: string, List: new () => { parentId: string | null }): [Record<string, Function>, Function] {
  const fed = { context: ["parentId"] };
  class SubresourcePage {
    parentId: string | null = null;
    @subresource(List, fed) rows: object | null = null;
  }
  class Section {
    parentId: string | null = null;
    @subresource(List, fed) rows: object | null = null;
  }
  class SectionPage {
    parentId: string | null = null;
    section = new Section();
    onHydrated(): void {
      this.section = of(Section, this.parentId);
    }
  }
  class HeldPage {
    parentId: string | null = null;
    rows = new List();
    onHydrated(): void {
      this.rows = of(List, this.parentId);
    }
  }
  class TreePage {
    parentId: string | null = null;
    component(): Component {
      return new VerticalLayout({ content: [new EmbeddedView(of(List, this.parentId))] });
    }
  }
  class OpeningPage {
    parentId: string | null = null;
    @button() dialog(): Component {
      return new Dialog({ headerTitle: "d", content: new EmbeddedView(of(List, this.parentId)) });
    }
    @button() drawer(): Component {
      return new Drawer({ headerTitle: "d", content: new EmbeddedView(of(List, this.parentId)) });
    }
    @button() returned(): object {
      return of(List, this.parentId);
    }
  }
  for (const page of [SubresourcePage, Section, SectionPage, HeldPage, TreePage, OpeningPage]) Object.defineProperty(page, "name", { value: `${page.name}Of${name.replace("-", "")}` });
  return [{ subresource: SubresourcePage, held: HeldPage, section: SectionPage, dialog: OpeningPage, drawer: OpeningPage, tree: TreePage, returned: OpeningPage }, Section];
}
const BUILT = Object.fromEntries(Object.entries(LISTS).map(([name, cls]) => [name, pagesOf(name, cls)]));
/** What TypeScript draws no list for: a list with no route held in a field (its island would load the page it
 *  is in, so it says so), and one an action answers with. Nothing there answers for anybody. */
const NOT_DRAWN = new Set(["held/crud-homeless", "held/listing-homeless", ...Object.keys(LISTS).map((name) => `returned/${name}`)]);

class Child {
  id = "";
  parentId: string | null = null;
  moveTo: string | null = null;
}
@ui("/lists/children")
class Children extends Crud(Child) {
  parentId: string | null = null;
  fetch(): Child[] {
    return [];
  }
  get(id: string): Child {
    return Object.assign(new Child(), { id, parentId: "A" });
  }
  save(child: Child): void {
    child.id ||= "c1";
    saved.push(`${this.parentId}/${child.parentId}/${child.moveTo}`);
  }
  delete(): void {}
}
class RoutedChildren extends Crud(Child) {
  parentId: string | null = null;
  fetch(): Child[] {
    return [];
  }
  get(id: string): Child {
    return Object.assign(new Child(), { id, parentId: "A" });
  }
  save(child: Child): void {
    child.id ||= "c1";
    saved.push(`${this.parentId}/${child.parentId}/${child.moveTo}`);
  }
  delete(): void {}
}
class Family {
  parentId: string | null = null;
  @subresource(Children, { context: ["parentId"] }) rows: Children | null = null;
}
const allPages = Object.values(BUILT).flatMap(([pages, section]) => [...new Set(Object.values(pages)), section]);
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      { route: "places/family/:parentId", viewModel: typeName(Family) },
      { route: "places/family/:parentId/children", viewModel: typeName(RoutedChildren) },
      ...allPages.map((page) => ({ route: `places/${page.name}/:parentId`, viewModel: typeName(page) })),
    ];
  }
}
const make = () => createSyncHandler(new MateuRegistry([...Object.values(LISTS), ...allPages, Children, RoutedChildren, Child, Family, Routes]), {});
type Handler = ReturnType<typeof make>;
beforeEach(() => void (store.length = saved.length = 0));

function all(tree: unknown, key: string, value: string): J[] {
  if (!tree || typeof tree !== "object") return [];
  const own = !Array.isArray(tree) && (tree as J)[key] === value ? [tree as J] : [];
  return [...own, ...Object.values(tree).flatMap((child) => all(child, key, value))];
}
const send = async (handler: Handler, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ parameters: {}, componentState: {}, actionId: "", ...structuredClone(rq) } as never)))) as J;

interface Drawn {
  route: string;
  state: J;
}
async function drawn(handler: Handler, place: string, name: string, componentState: J): Promise<Drawn | undefined> {
  const page = BUILT[name]![0][place]!;
  const route = `/places/${page.name}/A`;
  const answer = await send(handler, { route, consumedRoute: route, serverSideType: typeName(page), componentState, actionId: ["dialog", "drawer", "returned"].includes(place) ? place : "" });
  store.length = 0;
  const found = all(answer, "serverSideType", typeName(LISTS[name]!));
  const node = found.find((n) => Object.keys(n["initialData"] ?? {}).length) ?? found.find((n) => "children" in n);
  return node && { route: node["route"] ?? route, state: node["initialData"] ?? {} };
}
const ask = (handler: Handler, name: string, { route, state }: Drawn) =>
  send(handler, { route, consumedRoute: route.split("?")[0], serverSideType: typeName(LISTS[name]!), actionId: "search", componentState: state });
const askOrBeRefused = (handler: Handler, name: string, list: Drawn) => ask(handler, name, list).catch((e: unknown) => expect(e).toBeInstanceOf(MateuForbiddenException));

test("every place and every list is walked", () => {
  expect(Object.keys(BUILT["crud"]![0]).sort()).toEqual([...SPEC["places"]["names"]].sort());
  expect(Object.keys(LISTS).sort()).toEqual(Object.keys(SPEC["places"]["lists"]).sort());
  expect(SPEC["children"]["from"]).toEqual(["embedded", "route"]);
});

describe.each(SPEC["places"]["names"] as string[])("in %s", (place) => {
  test.each(Object.keys(LISTS))("%s keeps the parent its page gave it", async (name) => {
    const handler = make();
    const key = `${place}/${name}`;
    if (NOT_DRAWN.has(key)) {
      const got = await drawn(handler, place, name, {}).catch((e: unknown) => void expect(String(e)).toContain("no route of its own"));
      return expect(got).toBeUndefined();
    }
    const list = await drawn(handler, place, name, {});
    expect(list, "the list is drawn").toBeDefined();
    await ask(handler, name, list!);
    expect([...new Set(store)]).toEqual(["A"]);
    // without its seal it is refused, or answers for its own parent: never for none
    const { _seal, ...state } = list!.state;
    void _seal;
    const forged = await drawn(handler, place, name, { parentId: "B", section: { parentId: "B" } });
    for (const other of [{ route: list!.route.replace(/&_seal=[^&]*/, ""), state }, forged]) {
      store.length = 0;
      if (other) await askOrBeRefused(handler, name, other);
      expect(store.filter((parent) => parent !== "A")).toEqual([]);
    }
  });
});

test.each([["embedded", "create", "/new"], ["embedded", "save", "/c1/edit"], ["route", "create", "/new"], ["route", "save", "/c1/edit"]])("a child from %s is saved (%s) under the parent its list is of", async (from, actionId, inner) => {
  const handler = make();
  const claimed = { parentId: "B", moveTo: "B", ...(actionId === "save" ? { id: "c1" } : {}) };
  if (from === "embedded") {
    const page = await send(handler, { route: "/places/family/A", consumedRoute: "_empty", serverSideType: typeName(Family) });
    const island = all(page, "serverSideType", typeName(Children)).find((n) => n["initialData"])!;
    const [base, query] = (island["route"] as string).split("?");
    await send(handler, { route: `${base}${inner}?${query}`, consumedRoute: base, serverSideType: typeName(Children), actionId, componentState: { ...island["initialData"], _islandRoute: inner, ...claimed } });
  } else {
    const base = "/places/family/A/children";
    await send(handler, { route: base + inner, consumedRoute: base, serverSideType: typeName(RoutedChildren), actionId, componentState: claimed });
  }
  expect(saved).toEqual(["A/A/B"]);
});
