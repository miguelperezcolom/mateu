// The @version of a Crud's record (C# VersionedCrud, Python test_optimistic_lock): the Crud compares it and moves it.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, editInDrawer, typeName, ui, version } from "../src/index.js";

type J = Record<string, any>;

class Article {
  id = "";
  name = "";
  @version() version = 0;
}

const store = new Map<string, Article>();

@ui("/locked-articles")
class Articles extends Crud(Article) {
  fetch() {
    return [...store.values()];
  }
  get(id: string) {
    return store.get(id);
  }
  save(a: Article) {
    if (a.name === "boom") throw new Error("the store is away");
    store.set(a.id, a);
  }
  delete() {}
}

@ui("/locked-drawer") @editInDrawer()
class InDrawer extends Articles {}

const handler = createSyncHandler(new MateuRegistry([Articles, InDrawer]));
const send = async (cls: Function, rq: J): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ headers: {}, query: {} }, () => handler.handle({ serverSideType: typeName(cls), initiatorComponentId: "c1", ...rq })))) as J;
const save = (state: J, parameters: J = {}, actionId = "save") =>
  send(Articles, { route: "/locked-articles/1/edit", consumedRoute: "/locked-articles", actionId, componentState: state, parameters });

const seed = (v = 1) => {
  store.clear();
  store.set("1", Object.assign(new Article(), { id: "1", name: "Original", version: v }));
};
const now = () => [store.get("1")!.name, store.get("1")!.version];
const edited = (name: string, v: unknown = 1) => ({ id: "1", name, version: v });

describe("the @version of a Crud's record", () => {
  test("a save moves it forward, and a stale one is told and stores nothing", async () => {
    seed();
    await save(edited("Theirs"));
    expect(now()).toEqual(["Theirs", 2]);
    const told = JSON.stringify(await save(edited("Mine")));
    expect(told).toContain("changed while you were editing");
    expect(told).toContain('"actionId":"cancel-edit"');
    expect(told).toContain('"_forceOverwrite":true');
    expect(now()).toEqual(["Theirs", 2]);
    const over = JSON.stringify(await save(edited("Mine"), { _conflictDialog: true, _forceOverwrite: true }));
    expect(over).toContain("CloseModal");
    expect(now()).toEqual(["Mine", 3]);
  });

  test("a version ahead of the stored one, or missing, is saved from the stored one", async () => {
    seed(4);
    await save(edited("a", "999"));
    expect(now()).toEqual(["a", 5]);
    await save({ id: "1", name: "b" });
    expect(now()).toEqual(["b", 6]);
  });

  test("the edit form carries it and never shows it as an input", async () => {
    seed();
    const form = JSON.stringify(await send(Articles, { route: "/locked-articles/1/edit", consumedRoute: "/locked-articles" }));
    expect(form).toContain('"version":1');
    expect(form).not.toContain('"fieldId":"version"');
  });

  test("the conflict dialog's Reload closes it", async () => {
    seed(2);
    const reloaded = await save(edited("Mine"), { _conflictDialog: true }, "cancel-edit");
    expect(reloaded.commands[0].type).toBe("CloseModal");
  });

  test("a drawer drawn again after a failed save keeps the version it was opened with", async () => {
    seed(2);
    const failed = await send(InDrawer, { route: "/locked-drawer", consumedRoute: "/locked-drawer", actionId: "save", componentState: { ...edited("boom", 2), _drawer: true } });
    const drawn = JSON.stringify(failed);
    expect(drawn).toContain('"type":"Drawer"');
    expect(drawn).toContain('"version":2');
    expect(drawn).not.toContain('"version":3');
  });

  test("in the drawer: the dialog, Reload shows theirs, Overwrite wins", async () => {
    seed(2);
    const drawer = (actionId: string, parameters: J = {}) =>
      send(InDrawer, { route: "/locked-drawer", consumedRoute: "/locked-drawer", actionId, componentState: { ...edited("Mine"), _drawer: true }, parameters });
    expect(JSON.stringify(await drawer("save"))).toContain("changed while you were editing");
    expect(now()).toEqual(["Original", 2]);
    const reloaded = JSON.stringify(await drawer("cancel-edit", { _conflictDialog: true }));
    expect(reloaded).toContain("Original");
    expect(reloaded).toContain('"type":"Drawer"');
    const over = await drawer("save", { _conflictDialog: true, _forceOverwrite: true });
    expect(over["commands"].filter((c: J) => c["type"] === "CloseModal")).toHaveLength(2);
    expect(now()).toEqual(["Mine", 3]);
  });
});
