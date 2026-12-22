// The TypeScript half of `conformance/lists-in-tabs/host-shapes.json`: what a page fixes for a list it
// embeds is the server's, however the page comes to be drawn. Java, .NET and Python walk the same shapes.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, Crud, EditableView, inline, MateuForbiddenException, restOptions, RouteEntrySupplier, subresource, typeName, ui, type RouteEntry } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/host-shapes.json", import.meta.url), "utf8")) as J;
/** The parent of every call to a store. */
const store: (string | null)[] = [];

class Row {
  id = "r1";
  name = "row";
}
class OfParent extends Crud(Row) {
  parentId: string | null = null;
  fetch(): Row[] {
    store.push(this.parentId);
    return [new Row()];
  }
  get(): Row {
    return new Row();
  }
  save(): void {
    store.push(this.parentId);
  }
  delete(): void {
    store.push(this.parentId);
  }
}
@ui("/shapes/of-record")
class OfRecord extends OfParent {}
@ui("/shapes/of-section")
class OfSection extends OfParent {}
@ui("/shapes/held")
class Held extends OfParent {}

const held = <T extends { parentId: string | null }>(value: T): T => Object.assign(value, { parentId: "7" });

class Parent {
  id = "7";
  parentId = "7";
  @subresource(OfRecord, { context: ["parentId"] }) list: OfRecord | null = null;
}
@ui("/shapes/parents")
class Parents extends Crud(Parent) {
  fetch(): Parent[] {
    return [new Parent()];
  }
  get(): Parent {
    return new Parent();
  }
  save(): void {}
  delete(): void {}
}
class Section {
  parentId = "7";
  @subresource(OfSection, { context: ["parentId"] }) list: OfSection | null = null;
}
@ui("/shapes/section-page")
class SectionPage {
  title = "section";
  section = new Section();
}
@ui("/shapes/held-page")
class HeldPage {
  title = "held";
  list = held(new Held());
}

// ── a call the server makes for the list ──────────────────────────────────────
@ui("/shapes/proxied")
class Proxied extends OfParent {
  @restOptions({ url: "${secret.UPSTREAM}/parents/${state.parentId}/kinds", proxy: true }) kind = "";
}
@ui("/shapes/proxied-page")
class ProxiedPage {
  title = "proxied";
  list = held(new Proxied());
}

// ── a crud both in a tab and under its parent's route ─────────────────────────
class Routed extends OfParent {}
class RoutedHost {
  parentId: string | null = null;
  @subresource(Routed, { context: ["parentId"] }) list: Routed | null = null;
}
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [
      { route: "shapes/hosts/:parentId", viewModel: typeName(RoutedHost) },
      { route: "shapes/by-route/:parentId", viewModel: typeName(RoutedHost) },
      { route: "shapes/by-route/:parentId/rows", viewModel: typeName(Routed) },
    ];
  }
}

// ── an editable view that takes part in its host's save ───────────────────────
class Doc {
  number = "";
}
@ui("/shapes/doc-view")
class DocView extends EditableView<Doc, Doc> {
  parentId: string | null = null;
  view(): Doc {
    store.push(this.parentId);
    return new Doc();
  }
  editor(): Doc {
    return new Doc();
  }
  save(): void {
    store.push(this.parentId);
  }
}
@ui("/shapes/doc-page")
class DocPage {
  title = "doc";
  @inline({ participatesInHostSave: true }) doc = held(new DocView());
  @button() store(): void {}
}

const SHAPES: Record<string, [string, Function]> = {
  record: ["/shapes/parents/7", OfRecord],
  section: ["/shapes/section-page", OfSection],
  held: ["/shapes/held-page", Held],
};

let upstream: Server;
beforeAll(async () => {
  upstream = createServer((req, res) => {
    store.push(req.url ?? "");
    res.setHeader("content-type", "application/json");
    res.end("[]");
  });
  await new Promise<void>((done) => upstream.listen(0, "127.0.0.1", done));
});
afterAll(() => void upstream.close());
beforeEach(() => void (store.length = 0));

const handler = () =>
  createSyncHandler(new MateuRegistry([Parents, SectionPage, HeldPage, ProxiedPage, Proxied, DocPage, DocView, OfRecord, OfSection, Held, Routed, RoutedHost, Routes]), {
    secrets: (k) => (k === "UPSTREAM" ? `http://127.0.0.1:${(upstream.address() as AddressInfo).port}` : undefined),
  });

function all(tree: unknown, key: string, value: string): J[] {
  if (!tree || typeof tree !== "object") return [];
  const own = !Array.isArray(tree) && (tree as J)[key] === value ? [tree as J] : [];
  return [...own, ...Object.values(tree).flatMap((child) => all(child, key, value))];
}
const send = async (h: ReturnType<typeof handler>, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({}, () => h.handle({ parameters: {}, componentState: {}, ...structuredClone(rq) } as never)))) as J;
const island = async (h: ReturnType<typeof handler>, page: string, cls: Function): Promise<J> =>
  all(await send(h, { route: page, consumedRoute: "_empty" }), "serverSideType", typeName(cls)).find((n) => n["initialData"]?.["_seal"])!;
const withoutSeal = (route: string): string => route.replace(/&_seal=[^&]*/, "");

describe("what a page fixes for a list it embeds", () => {
  test("every shared shape is walked", () => expect(Object.keys(SHAPES).sort()).toEqual(Object.keys(SPEC["shapes"]).sort()));

  for (const shape of Object.keys(SPEC["shapes"])) {
    test.each(SPEC["cases"] as J[])(`${shape}: $name`, async (c) => {
      const [page, cls] = SHAPES[shape]!;
      const h = handler();
      const drawn = await island(h, page, cls);
      let state: J = structuredClone(drawn["initialData"]);
      expect(state["parentId"]).toBe("7");
      let route = drawn["route"] as string;
      const base = route.split("?")[0]!;
      if (c["seal"] === "stripped") {
        route = withoutSeal(route);
        delete state["_seal"];
      } else if (c["seal"] === "tampered") {
        const [body, signature] = (state["_seal"] as string).split(".") as [string, string];
        state["_seal"] = `${body}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
        route = `${withoutSeal(route)}&_seal=${state["_seal"]}`;
      }
      if (c["own"]) [route, state] = [base, {}];
      Object.assign(state, structuredClone(c["state"] ?? {}));
      store.length = 0;
      const search = send(h, { route, consumedRoute: base, serverSideType: typeName(cls), actionId: "search", componentState: state });
      if (c["refused"]) {
        await expect(search).rejects.toThrow(MateuForbiddenException);
        expect(store).toEqual([]);
        return;
      }
      await search;
      expect(new Set(store)).toEqual(new Set([c["parent"]]));
    });
  }

  test.each(SPEC["pageStates"]["states"] as J[])("the page's own request does not say what the list is about: %j", async (state) => {
    const answer = await send(handler(), { route: "/shapes/held-page", consumedRoute: "/shapes/held-page", serverSideType: typeName(HeldPage), componentState: state });
    const drawn = all(answer, "serverSideType", typeName(Held)).filter((n) => n["initialData"]?.["_seal"]);
    expect(drawn.map((n) => n["initialData"]["parentId"])).toEqual(["7"]);
  });

  test("a crud under its parent's route keeps it", async () => {
    const route = "/shapes/by-route/9/rows";
    await send(handler(), { route, consumedRoute: route, serverSideType: typeName(Routed), actionId: "search", componentState: { parentId: "8" } });
    expect(store).toEqual(["9"]);
  });

  test("a call the server makes for the list names the page's parent", async () => {
    const h = handler();
    const drawn = await island(h, "/shapes/proxied-page", Proxied);
    const state: J = { ...drawn["initialData"], parentId: "8" };
    const rq = { consumedRoute: "/shapes/proxied", serverSideType: typeName(Proxied), actionId: "__restfetch__", parameters: { _sourceKind: "options", _sourceId: "kind", parentId: "8" } };
    store.length = 0;
    await send(h, { ...rq, route: drawn["route"], componentState: state });
    expect(store).toEqual(["/parents/7/kinds"]);
    store.length = 0;
    delete state["_seal"];
    await expect(send(h, { ...rq, route: withoutSeal(drawn["route"]), componentState: state })).rejects.toThrow(MateuForbiddenException);
    expect(store).toEqual([]);
  });

  test("an editable view the page holds is the page's, alone and saved with its host", async () => {
    const h = handler();
    const drawn = await island(h, "/shapes/doc-page", DocView);
    const state: J = { ...drawn["initialData"], parentId: "8" };
    store.length = 0;
    const answer = await send(h, { route: "/shapes/doc-view?_embeddedMediator=1", consumedRoute: "/shapes/doc-view", serverSideType: typeName(DocView), actionId: "cancel-edit", componentState: state });
    expect(store).toEqual(["7"]);
    expect(all(answer, "serverSideType", typeName(DocView))[0]!["initialData"]["_seal"]).toBe(state["_seal"]);
    const host = { route: "/shapes/doc-page", consumedRoute: "/shapes/doc-page", serverSideType: typeName(DocPage), actionId: "store" };
    store.length = 0;
    await send(h, { ...host, componentState: { _islands: { doc: state } } });
    expect(store[0]).toBe("7");
    expect(store).not.toContain("8");
    store.length = 0;
    delete state["_seal"];
    delete state["_embeddedMediator"];
    await expect(send(h, { ...host, componentState: { _islands: { doc: state } } })).rejects.toThrow(MateuForbiddenException);
    expect(store).toEqual([]);
  });
});
