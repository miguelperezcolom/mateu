// Record presence (`@app({ presence: true })`) — the TypeScript mirror of Python's test_presence.py
// and Java's PresenceSyncTest: who else has a record open and who edits it, only signed-in callers,
// never across records or apps, expiry, bounds, and changes pushed on the live-updates stream to the
// people on the record only.
import { afterEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import * as presence from "../src/core/presence.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, eyesOnly, InMemoryPresenceStore, MateuHttp, ui, type PresenceMember } from "../src/index.js";
import { LIVE_UPDATES } from "../src/http/server.js";

@ui("/presence-desk")
@app("Desk", { presence: true })
class PresenceDesk {}

@ui("/presence-other")
@app("Other desk", { presence: true })
class PresenceOtherDesk {}

@ui("/presence-off")
@app("Plain desk")
class PresenceOffDesk {}

@ui("/presence-plain")
class PresencePlainView {}

@ui("/payroll-records")
@eyesOnly({ roles: ["hr"] })
class PresencePayrollRecords {}

@ui("/orders")
class PresenceOrderView {}

const CLASSES = [PresenceDesk, PresenceOtherDesk, PresenceOffDesk, PresencePlainView, PresencePayrollRecords, PresenceOrderView];
const VIEW = typeName(PresenceOrderView);
const T0 = new Date("2026-11-11T10:00:00Z");
const quiet = { error: () => {}, warn: () => {} };
type J = Record<string, unknown>;

async function report(store: InMemoryPresenceStore, appCls: Function, who: string | null, tab: string, route: string, state: string, view = VIEW): Promise<J | null> {
  const handler = createSyncHandler(new MateuRegistry(CLASSES), { logger: quiet, presenceStore: store });
  const inc = await withRequest({ identity: who ? { name: who } : null }, () =>
    handler.handle({ serverSideType: typeName(appCls), route: "/" + appCls.name, actionId: "_presence", parameters: { route, view, tab, state } }),
  );
  const cmd = ((inc["commands"] as J[]) ?? []).find((c) => c["type"] === "PresenceChanged");
  return cmd ? (cmd["data"] as J) : null;
}
const names = (d: J | null) => ((d?.["entries"] as J[]) ?? []).map((e) => [e["name"], e["editing"]]);

afterEach(() => {
  presence.setPresenceClock(undefined);
  presence.resetSweep();
});

describe("record presence", () => {
  test("the app says whether presence is on", async () => {
    const out = await new MateuHttp(CLASSES, { logger: quiet }).handle({ method: "POST", path: "/mateu/v3/sync/presence-desk", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/presence-desk", consumedRoute: "_empty", actionId: "", serverSideType: typeName(PresenceDesk) }) });
    expect(String(out.body)).toContain('"presence":true');
    const off = await new MateuHttp(CLASSES, { logger: quiet }).handle({ method: "POST", path: "/mateu/v3/sync/presence-off", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/presence-off", consumedRoute: "_empty", actionId: "", serverSideType: typeName(PresenceOffDesk) }) });
    expect(String(off.body)).not.toContain('"presence":true');
    expect(String(off.body)).toContain('Plain desk');
  });

  test("each one sees the others and who edits", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "a", "orders/7", "viewing");
    await report(store, PresenceDesk, "bob", "b", "orders/7/edit", "editing");
    const seenByAna = await report(store, PresenceDesk, "ana", "a", "/orders/7", "viewing");
    expect(seenByAna!["key"]).toBe("orders/7|" + VIEW);
    expect(names(seenByAna)).toEqual([["bob", true]]);
    expect((seenByAna!["entries"] as J[])[0]!["since"]).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(names(await report(store, PresenceDesk, "bob", "b", "orders/7/edit", "editing"))).toEqual([["ana", false]]);
  });

  test("one person in two tabs is one entry, editing if any tab edits", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "1", "orders/8", "viewing");
    await report(store, PresenceDesk, "ana", "2", "orders/8", "editing");
    expect(names(await report(store, PresenceDesk, "bob", "b", "orders/8", "viewing"))).toEqual([["ana", true]]);
  });

  test("another record or another app never sees it", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "a", "orders/9", "editing");
    expect(names(await report(store, PresenceDesk, "bob", "b", "orders/10", "viewing"))).toEqual([]);
    expect(names(await report(store, PresenceOtherDesk, "bob", "c", "orders/9", "viewing"))).toEqual([]);
  });

  test("anonymous callers neither show nor see", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "a", "orders/11", "viewing");
    expect(await report(store, PresenceDesk, null, "x", "orders/11", "editing")).toBeNull();
    expect(names(await report(store, PresenceDesk, "bob", "b", "orders/11", "viewing"))).toEqual([["ana", false]]);
  });

  test("a create page, an app without presence and a plain view take no part", async () => {
    const store = new InMemoryPresenceStore();
    expect(await report(store, PresenceDesk, "ana", "a", "orders/new", "editing")).toBeNull();
    expect(await report(store, PresenceOffDesk, "ana", "a", "orders/12", "viewing")).toBeNull();
    expect(await report(store, PresencePlainView, "ana", "a", "orders/13", "viewing")).toBeNull();
    expect(store.size()).toBe(0);
  });

  test("a record the caller cannot open, or a view the app does not expose, takes no part", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "a", "orders/30", "viewing");
    expect(await report(store, PresenceDesk, "bob", "b", "payroll-records/3", "editing")).toBeNull();
    expect(presence.isOn(store, presence.scopeOf("", typeName(PresenceDesk)), "payroll-records/3|" + VIEW, "bob")).toBe(false);
    expect(await report(store, PresenceDesk, "ana", "a", "orders/40", "viewing", "io.example.Nowhere")).toBeNull();
  });

  test("leaving takes the tab off", async () => {
    const store = new InMemoryPresenceStore();
    await report(store, PresenceDesk, "ana", "a", "orders/13", "editing");
    await report(store, PresenceDesk, "ana", "a", "orders/13", "leave");
    expect(names(await report(store, PresenceDesk, "bob", "b", "orders/13", "viewing"))).toEqual([]);
  });

  test("a record is its route and view class", () => {
    expect(presence.recordOf("/orders/7", "x.V")).toBe("orders/7|x.V");
    expect(presence.recordOf("orders/7/edit", "x.V")).toBe("orders/7|x.V");
    expect(presence.recordOf("orders/7/view?tab=2", "x.V")).toBe("orders/7|x.V");
    expect(presence.recordOf("//orders//7/", null)).toBe("orders/7|");
    expect(presence.recordOf("orders/new", "x.V")).toBeUndefined();
    expect(presence.recordOf("/", "x.V")).toBeUndefined();
    expect(presence.recordOf("a".repeat(600), "x.V")).toBeUndefined();
  });

  test("a tab not seen for thirty seconds is gone", () => {
    const store = new InMemoryPresenceStore();
    presence.setPresenceClock(() => T0);
    presence.touch(store, "s", "r|", "ana", "t", false);
    presence.setPresenceClock(() => new Date(T0.getTime() + 25_000));
    expect((presence.snapshot(store, "s", "r|", "bob")["entries"] as J[]).length).toBe(1);
    presence.setPresenceClock(() => new Date(T0.getTime() + 31_000));
    expect(presence.snapshot(store, "s", "r|", "bob")["entries"]).toEqual([]);
    presence.resetSweep();
    presence.sweep(store);
    expect(store.size()).toBe(0);
  });

  test("the store is bounded", () => {
    const store = new InMemoryPresenceStore();
    const m = (p: string): PresenceMember => ({ principal: p, name: p, tab: "t", editing: false, since: T0, lastSeen: T0 });
    for (let i = 0; i < InMemoryPresenceStore.MAX_MEMBERS_PER_RECORD; i++) expect(store.touch("s", "r", m(`p${i}`))).toBe(true);
    expect(store.touch("s", "r", m("one-too-many"))).toBe(false);
    expect(store.touch("s", "r", m("p0"))).toBe(true);
    for (let i = 0; i < InMemoryPresenceStore.MAX_COPIES_PER_PRINCIPAL; i++) expect(store.touch("s", `rec${i}`, m("busy"))).toBe(true);
    expect(store.touch("s", "one-more", m("busy"))).toBe(false);
    store.leave("s", "rec0", "busy", "t");
    expect(store.touch("s", "one-more", m("busy"))).toBe(true);
  });

  test("listeners hear joins, edits, leaves and expiries", () => {
    const store = new InMemoryPresenceStore();
    const heard: string[] = [];
    const unsubscribe = store.onChange((scope, record) => heard.push(`${scope}/${record}`));
    const m = (p: string, editing: boolean): PresenceMember => ({ principal: p, name: p, tab: "t", editing, since: T0, lastSeen: T0 });
    store.touch("s", "r", m("ana", false));
    store.touch("s", "r", m("ana", false)); // a heartbeat: no change
    store.touch("s", "r", m("ana", true));
    store.leave("s", "r", "ana", "t");
    store.touch("s", "r2", m("bob", false));
    store.expire(new Date(T0.getTime() + 60_000));
    unsubscribe();
    expect(heard).toEqual(["s/r", "s/r", "s/r", "s/r2", "s/r2"]);
    expect(store.size()).toBe(0);
  });

  test("changes are pushed on the stream only to the people on the record", async () => {
    const saved = { ...LIVE_UPDATES };
    LIVE_UPDATES.maxSeconds = 0.3;
    LIVE_UPDATES.heartbeatSeconds = 0.05;
    try {
      const store = new InMemoryPresenceStore();
      const m = new MateuHttp(CLASSES, { logger: quiet, presenceStore: store });
      const post = (who: string, actionId: string, parameters: J = {}, kind = "sync") =>
        m.handle({
          method: "POST",
          path: `/mateu/v3/${kind}/presence-desk`,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ serverSideType: typeName(PresenceDesk), actionId, route: "/presence-desk", componentState: {}, parameters }),
          principal: { name: who },
        });
      const report = (who: string, route: string, state: string) => post(who, "_presence", { route, view: VIEW, tab: "t-" + who, state });
      await report("ana", "orders/14", "viewing");
      const anaStream = await post("ana", "_live-updates", {}, "sse");
      const carlStream = await post("carl", "_live-updates", {}, "sse");
      await report("bob", "orders/14/edit", "editing");
      const read = async (out: { body: unknown }) => {
        const events: J[] = [];
        for await (const chunk of out.body as AsyncIterable<string>) events.push(JSON.parse(chunk.slice(6)) as J);
        return events.flatMap((e) => (e["commands"] as J[]).filter((c) => c["type"] === "PresenceChanged").map((c) => c["data"] as J));
      };
      const [ana, carl] = await Promise.all([read(anaStream), read(carlStream)]);
      expect(ana.map((d) => names(d))).toContainEqual([["bob", true]]);
      expect(carl).toEqual([]);
    } finally {
      Object.assign(LIVE_UPDATES, saved);
    }
  });
});
