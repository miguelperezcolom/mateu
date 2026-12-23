// The TypeScript half of `conformance/lists-in-tabs/page-calls.json`: what the server does on a page's behalf
// uses the page's checked values, whichever way the page declares it.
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
class Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "calls/page/:parentId", viewModel: typeName(Calls), data: { url, proxy: true } } as RouteEntry];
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

const make = () => createSyncHandler(new MateuRegistry([Calls, Section, Routes]), {});
const send = async (handler: ReturnType<typeof make>, actionId = "", componentState: J = {}, parameters: J = {}, query: Record<string, string> = {}): Promise<J> =>
  JSON.parse(JSON.stringify(await withRequest({ query }, () => handler.handle(structuredClone({ route: "/calls/page/A", consumedRoute: "/calls/page/A", serverSideType: typeName(Calls), actionId, componentState, parameters }) as never)))) as J;
const drawn = (answer: J): J => answer["fragments"][0]["component"]["initialData"] as J;

describe.each(["options", "data"])("a proxied call (%s) is made for what the page says", (kind) => {
  test.each((SPEC["calls"] as J[]).flatMap((c) => [[c["name"], false, c], [c["name"], true, c]] as [string, boolean, J][]))("%s, with the page seal: %s", async (_name, sealed, c) => {
    const handler = make();
    const state = sealed ? drawn(await send(handler)) : {};
    await send(handler, "__restfetch__", { ...state, ...c["state"] }, { _sourceKind: kind, _sourceId: "option", ...c["parameters"] }, c["query"]);
    expect(asked).toEqual([c["asks"]]);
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
