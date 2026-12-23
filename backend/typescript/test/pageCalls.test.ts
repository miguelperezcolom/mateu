// The TypeScript half of `conformance/lists-in-tabs/page-calls.json`: what the server does on a page's behalf
// uses the page's checked values, whichever way the page declares it. A request that says something else with
// no signature of the page is refused: the user reloads the page.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, readOnly, restOptions, RouteEntrySupplier, typeName, ui, UserFacingException, type RouteEntry } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/page-calls.json", import.meta.url), "utf8")) as J;
const url = "http://up.test/${state.parentId}/${state.status}/${state.note}/${state.section.ref}/${state.extra}";
const enabledWhen = SPEC["enabledWhen"]["expression"] as string;
let ran = 0;

class Section {
  @readOnly() ref = "in";
  text = "";
}
@ui("/calls/home")
class Calls {
  @readOnly() parentId = "";
  @readOnly() status = "closed";
  note = "";
  section = new Section();
  @restOptions({ url, proxy: true }) option = "";
  @button() reopen(): this {
    this.status = "open";
    return this;
  }
  @button("Pay", { enabledWhen, disabledReason: "closed" }) pay(): void {
    ran++;
  }
}
let derivedRan = 0;
const load = (slot: string): { id?: string } => ({ id: ({ "1": "T1", "2": "T2" } as J)[slot] as string | undefined });
class Derived {
  slot = "";
  @readOnly() bookingId = "";
  @readOnly() tripId = "";
  onHydrated(): void {
    if (this.bookingId) return;
    this.bookingId = (({ "1": "A", "2": "B" }) as J)[this.slot] ?? "";
    this.tripId = load(this.slot).id ?? "";
  }
  @button("Pay", { enabledWhen: SPEC["derived"]["enabledWhen"] as string, disabledReason: "closed" }) pay(): void {
    derivedRan++;
  }
}
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "calls/page/:parentId", viewModel: typeName(Calls), data: { url, proxy: true } } as RouteEntry, { route: "calls/slot/:slot", viewModel: typeName(Derived), data: { url: "http://up.test/derived/${state.bookingId}/${state.tripId}", proxy: true } } as RouteEntry];
  }
}
const asked: string[] = [];
beforeEach(() => {
  ran = asked.length = 0;
  vi.stubGlobal("fetch", (to: string) => {
    asked.push(new URL(to).pathname);
    return Promise.resolve(new Response("[]"));
  });
});
afterEach(() => vi.unstubAllGlobals());

const make = () => createSyncHandler(new MateuRegistry([Calls, Section, Derived, Routes]), {});
const send = async (handler: ReturnType<typeof make>, actionId = "", componentState: J = {}, parameters: J = {}, query: Record<string, string> = {}): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ query }, () => handler.handle(structuredClone({ route: "/calls/page/A", consumedRoute: "/calls/page/A", serverSideType: typeName(Calls), actionId, componentState, parameters }) as never)))) as J;
const drawn = (answer: J): J => answer["fragments"][0]["component"]["initialData"] as J;

describe.each(["options", "data"])("a proxied call (%s) is made for what the page says", (kind) => {
  test.each((SPEC["calls"] as J[]).flatMap((c) => [[c["name"], false, c], [c["name"], true, c]] as [string, boolean, J][]))("%s, with the page seal: %s", async (_name, sealed, c) => {
    const handler = make();
    const state = sealed ? drawn(await send(handler)) : {};
    const reload = await send(handler, "__restfetch__", { ...state, ...c["state"] }, { _sourceKind: kind, _sourceId: "option", ...c["parameters"] }, c["query"]).then(() => undefined, (e: unknown) => String(e));
    if (reload === undefined) return expect(asked).toEqual([c["asks"]]);
    expect([sealed, "state" in c, asked]).toEqual([false, true, []]);
    expect(reload).toContain("Reload");
  });
});

test("a button is enabled by what the page says", async () => {
  const handler = make();
  const state = drawn(await send(handler));
  for (const claimed of [{ status: "open" }, { ...state, status: "open" }, state, {}]) await expect(send(handler, "pay", claimed)).rejects.toThrow(UserFacingException);
  expect(ran).toBe(0);
  const reopened = drawn(await send(handler, "reopen", state));
  expect(reopened["status"]).toBe("open");
  await send(handler, "pay", reopened);
  expect(ran).toBe(1);
});

test("a page opened before this version asks to be loaded again, for what its code changed", async () => {
  const handler = make();
  const state = drawn(await send(handler));
  const { _pageSeal, ...old } = drawn(await send(handler, "reopen", state));
  expect(_pageSeal).toBeTypeOf("string");
  await expect(send(handler, "pay", old)).rejects.toThrow("Reload");
  await expect(send(handler, "__restfetch__", old, { _sourceKind: "data" })).rejects.toThrow("Reload");
  // nor does a signature changed by hand
  await expect(send(handler, "pay", { ...old, _pageSeal: `${String(_pageSeal).slice(0, -2)}xx` })).rejects.toThrow("Reload");
  expect([ran, asked]).toEqual([0, []]);
});

test("a signature is of one user", async () => {
  const handler = make();
  const as = (name: string, actionId: string, componentState: J): Promise<J> =>
    withRequest({ identity: { name } as never }, () => handler.handle({ route: "/calls/page/A", consumedRoute: "/calls/page/A", serverSideType: typeName(Calls), actionId, componentState, parameters: {} } as never)) as Promise<J>;
  const reopened = drawn(await as("ana", "reopen", drawn(await as("ana", "", {}))));
  await as("ana", "pay", reopened);
  await expect(as("leo", "pay", reopened)).rejects.toThrow("Reload");
  expect(ran).toBe(1);
});

test.each((SPEC["derived"]["requests"] as J[]).map((c) => [c["name"], c] as [string, J]))("what a page's code derives from its address is of that address: %s", async (_name, c) => {
  const handler = make();
  const to = async (actionId = "", componentState: J = {}, parameters: J = {}): Promise<J> =>
    JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "/calls/slot/1", consumedRoute: "/calls/slot/1", serverSideType: typeName(Derived), actionId, componentState, parameters } as never)))) as J;
  derivedRan = 0;
  const state: J = c["drawn"] ? { ...drawn(await to()) } : {};
  if (!c["token"]) delete state["_pageSeal"];
  Object.assign(state, c["state"]);
  const reload = await to("__restfetch__", state, { _sourceKind: "data" }).then(() => undefined, (e: unknown) => String(e));
  if (reload === undefined) expect(asked).toEqual([SPEC["derived"]["asks"]]);
  else {
    expect(reload).toContain("Reload");
    expect(asked).toEqual([]);
  }
  await expect(to("pay", state)).rejects.toThrow();
  expect(derivedRan).toBe(0);
});
