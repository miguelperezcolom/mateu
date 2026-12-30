// Saved listing views on the server (Java's SavedViewsActionRunner): each caller has their own, bounded and checked.
import { describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { app, InMemorySavedViewStore, typeName, ui } from "../src/index.js";

type J = Record<string, any>;

@app("Desk")
@ui("")
class Desk {}

async function send(handler: ReturnType<typeof createSyncHandler>, actionId: string, parameters: J, identity: CallerIdentity | null): Promise<J> {
  return withRequest({ identity }, () => handler.handle({ serverSideType: typeName(Desk), route: "", actionId, parameters })) as Promise<J>;
}
const handlerWith = (options: HandlerOptions = {}) => createSyncHandler(new MateuRegistry([Desk]), options);
const views = (inc: J) => inc.fragments[0].data._savedViews;
const ann = { name: "ann" };

describe("saved views", () => {
  test("save, rename, default and delete: the caller's own", async () => {
    const h = handlerWith({ savedViewStore: new InMemorySavedViewStore() });
    const s = { scope: "guests" };
    await send(h, "_saved-views-save", { ...s, name: " Mine ", values: { name: "x", empty: "", tags: ["a", null] }, isDefault: true }, ann);
    expect(views(await send(h, "_saved-views-list", s, ann))).toEqual([{ name: "Mine", values: { name: "x", tags: ["a"] }, isDefault: true }]);
    expect(views(await send(h, "_saved-views-list", s, { name: "bob" }))).toEqual([]);
    await send(h, "_saved-views-save", { ...s, name: "Other", values: { searchText: "z" }, isDefault: true }, ann);
    await send(h, "_saved-views-rename", { ...s, name: "Mine", newName: "Old" }, ann);
    expect(views(await send(h, "_saved-views-default", { ...s, name: "Old" }, ann)).map((v: J) => [v.name, v.isDefault])).toEqual([["Other", false], ["Old", true]]);
    expect(views(await send(h, "_saved-views-delete", { ...s, name: "Old" }, ann)).map((v: J) => v.name)).toEqual(["Other"]);
  });

  test("anonymous callers and browser storage are refused; the app says where they live", async () => {
    const h = handlerWith();
    await expect(send(h, "_saved-views-list", { scope: "g" }, null)).rejects.toThrow(/not available/);
    await expect(send(handlerWith({ savedViews: "browser" }), "_saved-views-list", { scope: "g" }, ann)).rejects.toThrow(/not available/);
    const appOf = async (identity: CallerIdentity | null, options: HandlerOptions = {}) =>
      JSON.stringify(await withRequest({ identity }, () => handlerWith(options).handle({ serverSideType: typeName(Desk), route: "", consumedRoute: "_empty" })));
    expect(await appOf(ann)).toContain('"savedViewsOnServer":true');
    expect(await appOf(null)).not.toContain("savedViewsOnServer");
    expect(await appOf(ann, { savedViews: "browser" })).not.toContain("savedViewsOnServer");
  });

  test("what cannot be saved is refused", async () => {
    const h = handlerWith({ savedViewStore: new InMemorySavedViewStore() });
    const save = (p: J) => send(h, "_saved-views-save", { scope: "g", name: "n", values: { a: 1 }, ...p }, ann);
    await expect(save({ values: { a: { b: 1 } } })).rejects.toThrow("That view cannot be saved.");
    await expect(save({ values: { a: "x".repeat(2001) } })).rejects.toThrow("That view cannot be saved.");
    await expect(save({ values: {} })).rejects.toThrow("Apply some filters first.");
    await expect(save({ name: "a\u0001b" })).rejects.toThrow("That name is too long.");
    await expect(save({ scope: " " })).rejects.toThrow("Which listing?");
    await expect(send(h, "_saved-views-default", { scope: "g", name: "no" }, ann)).rejects.toThrow("That view no longer exists.");
    for (let i = 0; i < 50; i++) await save({ name: `v${i}` });
    await expect(save({ name: "one more" })).rejects.toThrow(/too many saved views/);
  });
});
