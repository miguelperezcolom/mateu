// Remote push and the live delivery of inbox entries.
import { describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { createMateu } from "../src/http/server.js";
import {
  app, button, InMemoryPushTokenStore, LiveNotifications, Message, PushNotifications, typeName, ui,
  type AppNotification, type PushMessage, type PushToken,
} from "../src/index.js";

type J = Record<string, any>;

@ui("shell")
@app({ osNotifications: true, liveUpdates: true, inbox: true })
class Shell {}

@ui("work")
class Work {
  @button() run() {
    return new Message("Report ready", { persistence: "inbox", title: "Reports", key: "r1" });
  }
}

const sent: { message: PushMessage; tokens: PushToken[] }[] = [];
const sender = {
  send(message: PushMessage, tokens: PushToken[]) {
    sent.push({ message, tokens });
    return { accepted: 0, unregisteredTokens: tokens.filter((t) => t.token === "gone").map((t) => t.token) };
  },
};

const make = (options: HandlerOptions = {}) => createSyncHandler(new MateuRegistry([Shell, Work]), options);
const call = (handler: ReturnType<typeof make>, identity: CallerIdentity | null, rq: J, headers: Record<string, string> = {}) =>
  withRequest({ identity, headers }, () => handler.handle({ serverSideType: typeName(Shell), route: "shell", ...rq })) as Promise<J>;
const register = (token: string, extra: J = {}) => ({ actionId: "_push-register", parameters: { token, ...extra } });
const tick = () => new Promise((r) => setTimeout(r, 10));

describe("remote push", () => {
  test("register, deliver the inbox entry, unregister what is gone", async () => {
    const store = new InMemoryPushTokenStore();
    const handler = make({ pushSender: sender, pushTokenStore: store });
    const changes: J[] = [];
    const off = LiveNotifications.subscribe((c) => changes.push(c));
    expect((await call(handler, { name: "ana" }, register("t1", { platform: "ios", deviceId: "d1", ui: "javascript:x" }))).fragments[0].data).toEqual({ _push: { registered: true } });
    await call(handler, { name: "ana" }, register("gone"));
    expect(store.tokensFor("ana")[0]).toEqual({ token: "t1", platform: "ios", deviceId: "d1", ui: null });
    sent.length = 0;
    await withRequest({ identity: { name: "ana" } }, () => handler.handle({ serverSideType: typeName(Work), route: "work", actionId: "run" }));
    await tick();
    off();
    expect(sent[0]!.message).toMatchObject({ title: "Reports", text: "Report ready", id: "r1" });
    expect(store.tokensFor("ana").map((t) => t.token)).toEqual(["t1"]);
    expect(changes).toMatchObject([{ principal: "ana", notification: { id: "r1" } }]);
    await call(handler, null, { actionId: "_push-unregister", parameters: { token: "t1" } });
    expect(store.tokensFor("ana")).toEqual([]);
  });

  test("anonymous by session; nothing kept without a sender or an owner; a token is needed", async () => {
    const store = new InMemoryPushTokenStore();
    const handler = make({ pushSender: sender, pushTokenStore: store });
    await call(handler, null, register("t2"), { "X-Session-Id": "s1" });
    expect(store.tokensFor(PushNotifications.sessionKey("s1"))).toHaveLength(1);
    expect((await call(handler, null, register("t3"))).fragments[0].data._push.registered).toBe(false);
    expect((await call(make({ pushTokenStore: store }), { name: "bo" }, register("t4"))).fragments[0].data._push.registered).toBe(false);
    expect(store.tokensFor("bo")).toEqual([]);
    await expect(call(handler, { name: "bo" }, register("has space"))).rejects.toThrow("A push token is needed.");
  });

  test("the app says so on its shell only when something sends", async () => {
    const md = async (options: HandlerOptions) => (await call(make(options), null, {})).fragments[0].component.metadata;
    expect(await md({ pushSender: sender })).toMatchObject({ osNotifications: true, pushNotifications: true });
    expect((await md({})).pushNotifications).toBeUndefined();
  });

  test("the event stream carries the caller's own inbox changes, not another's", async () => {
    const http = createMateu([Shell]);
    const answer = await http.handle({ method: "POST", path: "/mateu/v3/sse/shell", headers: { "content-type": "application/json" }, body: JSON.stringify({ serverSideType: typeName(Shell), actionId: "_live-updates" }), principal: { name: "ana" } });
    const stream = (answer.body as AsyncIterable<string>)[Symbol.asyncIterator]();
    await stream.next();
    const entry: AppNotification = { id: "n1", title: "Hi" };
    LiveNotifications.publish("bo", { id: "n0", title: "Not yours" });
    LiveNotifications.publish("ana", entry);
    const event = String((await stream.next()).value);
    expect(event).toContain('"type":"NotificationsChanged"');
    expect(event).toContain('"id":"n1"');
    expect(event).not.toContain("Not yours");
    await stream.return?.();
  });
});
