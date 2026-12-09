// The resolver's pieces on their own (Python's test_microfrontend_server_resolver.py,
// test_embedded_microfrontend_chrome.py and test_yaml_content_slot.py): cancellation at the
// deadline, the registry's url matching, the remote side's cache stamp, the in-memory store,
// correlation, settings, the plain micro frontend's wire, embedded chrome and YAML content slots.
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { SERVER_RESOLUTION, settingsFrom, envNameOf } from "../src/core/microfrontends.js";
import {
  ContentSlot,
  DefaultCorrelationIdProvider,
  DefaultRemoteRegistry,
  FetchMicroFrontendHttpClient,
  FragmentCachePolicies,
  InMemoryFragmentCacheStore,
  MateuRegistry,
  MicroFrontend,
  MicroFrontendServerResolver,
  RemoteCallError,
  RemoteCatalogSupplier,
  Text,
  UICommand,
  VerticalLayout,
  button,
  cacheableFragment,
  microFrontendId,
  remotesFromSettings,
  stampFragmentCache,
  title,
  ui,
  withRequest,
  type MicroFrontendHttpClient,
  type RemoteDescriptor,
} from "../src/index.js";

type Json = Record<string, any>;
const quiet = { error: () => {}, warn: () => {}, info: () => {} };
const BASE = "https://orders.acme.com/ui";

class Orders extends RemoteCatalogSupplier {
  remotes(): RemoteDescriptor[] {
    return [{ id: "orders", baseUrl: BASE }];
  }
}

class HangingClient implements MicroFrontendHttpClient {
  started = 0;
  cancelled = 0;
  postJson(_url: string, _payload: unknown, _headers: Record<string, string>, signal: AbortSignal): Promise<Json | null> {
    this.started++;
    return new Promise((_, reject) => {
      signal.addEventListener("abort", () => {
        this.cancelled++;
        reject(new Error("aborted"));
      });
    });
  }
}

const resolver = (http: MicroFrontendHttpClient) => new MicroFrontendServerResolver({ registry: new DefaultRemoteRegistry([new Orders()]), http, logger: quiet });

function pageWith(baseUrl: string): Json {
  const md: Json = { type: "MicroFrontend", baseUrl, route: "/x" };
  (md as Record<symbol, unknown>)[SERVER_RESOLUTION] = { timeoutMs: 80, degradeToClient: true };
  return { commands: [], messages: [], fragments: [{ targetComponentId: "page", action: "Replace", component: { type: "ClientSide", id: "mfe", children: [], metadata: md } }] };
}

describe("the resolver", () => {
  test("the call still running at the deadline is cancelled", async () => {
    const http = new HangingClient();
    const resolved = await resolver(http).resolve(pageWith(BASE + "/orders"), {});
    expect([http.started, http.cancelled]).toEqual([1, 1]);
    const md = JSON.parse(JSON.stringify(resolved))["fragments"][0]["component"]["metadata"];
    expect(md).toEqual({ type: "MicroFrontend", baseUrl: BASE + "/orders", route: "/x" });
  });

  test.each(["https://orders.acme.com/uix", "https://orders.acme.com.evil.io/ui", "http://orders.acme.com/ui", "https://orders.acme.com:8443/ui", "https://orders.acme.com/ui/../admin", "https://user@orders.acme.com/ui"])(
    "%s only looks like a registered remote: refused",
    async (url) => {
      const http = new HangingClient();
      await expect(resolver(http).resolve(pageWith(url), {})).rejects.toThrow(/is not under any registered remote/);
      expect(http.started).toBe(0);
    },
  );

  test("the registry matches by scheme, host, port and path segment; explicit remotes win", () => {
    class Supplier extends RemoteCatalogSupplier {
      remotes(): RemoteDescriptor[] {
        return [
          { id: "root", baseUrl: "https://a.com" },
          { id: "deep", baseUrl: "https://a.com/x" },
          { id: "hub", baseUrl: "/_content-hub" },
          { id: "bad", baseUrl: "ftp://a.com" },
        ];
      }
    }
    const registry = new DefaultRemoteRegistry([new Supplier()], [{ id: "props", baseUrl: "https://b.com/p", timeoutMs: 250 }]);
    expect(registry.forUrl("https://a.com/x/y")?.id).toBe("deep");
    expect(registry.forUrl("https://a.com/xy")?.id).toBe("root");
    expect(registry.forUrl("https://A.com:443/x")?.id).toBe("deep");
    expect(registry.forUrl("/_content-hub")?.id).toBe("hub");
    expect(registry.forUrl("/_content-hubx")).toBeUndefined();
    expect(registry.forUrl("https://b.com/p/q")?.timeoutMs).toBe(250);
    expect(registry.byId("bad")).toBeUndefined();
    expect(new DefaultRemoteRegistry([new Orders()], [{ id: "orders", baseUrl: "https://other.com", timeoutMs: 5 }]).byId("orders")?.baseUrl).toBe("https://other.com");
  });

  test("the island id matches the renderers'", () => {
    expect(microFrontendId("https://a.com/x", "/r", null, "T")).toBe("mfe_https___a_com_x__r__T");
  });

  test("the correlation id is the caller's when sane", () => {
    const provider = new DefaultCorrelationIdProvider();
    expect(provider.correlationId({ headers: { "x-mateu-correlation-id": "abc-1" } })).toBe("abc-1");
    expect(provider.correlationId({ headers: { "x-mateu-correlation-id": "a\r\nInjected: 1" }, correlationId: "own-1" })).toBe("own-1");
    expect(provider.correlationId({ headers: { traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01" } })).toBe("4bf92f3577b34da6a3ce929d0e0e4736");
    expect(provider.correlationId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("the in-memory store expires and stays bounded", () => {
    let now = 0;
    const store = new InMemoryFragmentCacheStore(2, () => now);
    store.put("a", "1", 10);
    expect(store.get("a")).toBe("1");
    now = 10;
    expect(store.get("a")).toBeUndefined();
    store.put("a", "1", 10);
    store.put("b", "2", 10);
    store.put("c", "3", 10);
    expect(store.get("a")).toBeUndefined();
    expect(store.get("c")).toBe("3");
    store.put("z", "0", 0);
    expect(store.get("z")).toBeUndefined();
  });
});

@cacheableFragment(30, "shared")
class AnnotatedView {}

class KeyedView {
  fragmentCachePolicy() {
    return FragmentCachePolicies.byKey("aud-A", 60);
  }
}

describe("the remote side's cache policy", () => {
  test("a view declares its policy on its loads only", () => {
    const page = pageWith(BASE);
    expect(stampFragmentCache(page, "", {}, [AnnotatedView])["fragmentCache"]).toEqual({ maxAgeSeconds: 30, varyBy: "shared", key: undefined, notModified: false });
    expect(stampFragmentCache(page, "save", {}, [AnnotatedView])["fragmentCache"]).toBeUndefined();
    expect(stampFragmentCache(page, "", {}, [{}])["fragmentCache"]).toBeUndefined();
    expect(page["fragmentCache"]).toBeUndefined();
  });

  test("a remote answers not-modified without the fragments when the host holds the key", () => {
    const page = pageWith(BASE);
    const stamped = stampFragmentCache(page, "", { headers: { "x-mateu-fragment-keys": "aud-B, aud-A" } }, [new KeyedView()]);
    expect((stamped["fragmentCache"] as Json)["notModified"]).toBe(true);
    expect(stamped["fragments"]).toEqual([]);
    const fresh = stampFragmentCache(page, "", {}, [new KeyedView()]);
    expect(fresh["fragmentCache"]).toEqual({ maxAgeSeconds: 60, varyBy: "key", key: "aud-A", notModified: false });
    expect(fresh["fragments"]).toHaveLength(1);
  });

  test("the handler stamps a routed view's policy on its load answers", async () => {
    @ui("cached-remote-view")
    @cacheableFragment(45, "user")
    class CachedRemoteView {
      component() {
        return new Text({ text: "hi" });
      }
    }
    @ui("keyed-remote-view")
    class KeyedRemoteView {
      fragmentCachePolicy() {
        return FragmentCachePolicies.byKey("k1", 60);
      }
      component() {
        return new Text({ text: "hi" });
      }
    }
    const handler = createSyncHandler(new MateuRegistry([CachedRemoteView, KeyedRemoteView]), { logger: quiet });
    const load = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route: "cached-remote-view", actionId: "" }))));
    expect(load["fragmentCache"]).toEqual({ maxAgeSeconds: 45, varyBy: "user", notModified: false });
    const held = await withRequest({ headers: { "x-mateu-fragment-keys": "k1" } }, () => handler.handle({ route: "keyed-remote-view", actionId: "" }));
    expect(held["fragments"]).toEqual([]);
    expect((held["fragmentCache"] as Json)["notModified"]).toBe(true);
  });
});

function find(node: unknown, type: string): Json | undefined {
  if (Array.isArray(node)) {
    for (const v of node) {
      const hit = find(v, type);
      if (hit) return hit;
    }
  } else if (node && typeof node === "object") {
    if ((node as Json)["type"] === type) return node as Json;
    for (const v of Object.values(node)) {
      const hit = find(v, type);
      if (hit) return hit;
    }
  }
  return undefined;
}

describe("the views", () => {
  test("a client micro frontend maps exactly as before and marks nothing", async () => {
    @ui("plain-mfe")
    class Plain {
      component() {
        return new MicroFrontend({ baseUrl: "https://x.com", route: "/r" });
      }
    }
    const inc = JSON.parse(JSON.stringify(await createSyncHandler(new MateuRegistry([Plain]), { logger: quiet }).handle({ route: "plain-mfe", actionId: "" })));
    expect(find(inc, "MicroFrontend")).toEqual({ type: "MicroFrontend", baseUrl: "https://x.com", route: "/r" });
    expect(inc["fragmentCache"]).toBeUndefined();
  });

  test("a fluent slot with no content remote paints its fallback and never fails", async () => {
    @ui("fluent-slot")
    class FluentSlot {
      component() {
        return new VerticalLayout({ children: [new ContentSlot({ key: "app.screen.help", fallback: "Help is on its way" }), new ContentSlot({ key: "app.screen.nothing" })] });
      }
    }
    const text = JSON.stringify(await createSyncHandler(new MateuRegistry([FluentSlot]), { logger: quiet }).handle({ route: "fluent-slot", actionId: "" }));
    expect(text).toContain("Help is on its way");
    expect(text).not.toContain("MicroFrontend");
    expect(text).not.toContain("slot_app_screen_nothing");
  });

  test("a YAML ContentSlot is the fluent one: with no content remote, its fallback", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-slot-"));
    writeFileSync(
      join(dir, "home.yaml"),
      `layout:
  type: VerticalLayout
  content:
    - {type: Text, text: Home}
    - {type: ContentSlot, key: shop.home.banner, fallback: Welcome to the shop, timeoutMs: 300, degradeToClient: false, style: "width: 100%"}
    - {type: ContentSlot, key: shop.home.nothing}
`,
    );
    const text = JSON.stringify(await createSyncHandler(new MateuRegistry([]), { specsDirectory: dir, logger: quiet }).handle({ route: "home", actionId: "" }));
    expect(text).toContain("Welcome to the shop");
    expect(text).not.toContain("MicroFrontend");
    expect(text).not.toContain("slot_shop_home_nothing");
  });
});

@ui("remote-orders")
@title("Orders")
class RemoteOrders {
  note = "";
  @button()
  refresh() {
    return [new UICommand("PushStateToHistory", "/remote-orders/1"), UICommand.dispatchEvent("orders-refreshed")];
  }
}

@ui("host-page")
@title("Host")
class HostPage {
  component() {
    return new VerticalLayout({
      children: [...(["NONE", "COMPACT", "PAGE"] as const).map((chrome) => new MicroFrontend({ baseUrl: "https://orders", route: "/remote-orders", chrome })), new MicroFrontend({ baseUrl: "https://orders", route: "/remote-orders" })],
    });
  }
}

describe("embedded chrome", () => {
  const WINDOW = ["SetWindowTitle", "SetFavicon", "PushStateToHistory"];
  const handler = () => createSyncHandler(new MateuRegistry([RemoteOrders, HostPage]), { logger: quiet });
  const types = (inc: Json) => (inc["commands"] as Json[]).map((c) => c["type"]);

  test("a top-level load still names the window; an embedded one never, whatever the chrome", async () => {
    expect(types(await handler().handle({ route: "remote-orders" }))).toContain("SetWindowTitle");
    for (const chrome of ["NONE", "COMPACT", "PAGE"]) {
      const inc = await handler().handle({ route: "remote-orders", embeddedChrome: chrome });
      expect(types(inc).filter((t) => WINDOW.includes(t))).toEqual([]);
      expect((inc["fragments"] as unknown[]).length).toBeGreaterThan(0);
    }
  });

  test("an embedded action sends no window commands either", async () => {
    const rq = { route: "remote-orders", serverSideType: "RemoteOrders", actionId: "refresh" };
    expect(types(await handler().handle({ ...rq }))).toContain("PushStateToHistory");
    const embedded = types(await handler().handle({ ...rq, embeddedChrome: "COMPACT" }));
    expect(embedded.filter((t) => WINDOW.includes(t))).toEqual([]);
    expect(embedded).toContain("DispatchEvent");
  });

  test("the chrome travels on the wire only when set", async () => {
    const out = JSON.stringify(await handler().handle({ route: "host-page" }));
    expect(out.match(/"chrome"/g)).toHaveLength(3);
    expect(out).toContain('"chrome":"NONE"');
    expect(out).toContain('"chrome":"PAGE"');
  });

  test("the host asks a server-resolved island as an embedded one", () => {
    const r = new MicroFrontendServerResolver({ logger: quiet });
    const plan = (md: Json) => ({ found: { metadata: md }, route: "/remote-orders", baseUrl: "https://orders" });
    expect(r.requestFor(plan({ type: "MicroFrontend", baseUrl: "https://orders", route: "/remote-orders", chrome: "NONE" }))["embeddedChrome"]).toBe("NONE");
    expect(r.requestFor(plan({ type: "MicroFrontend", baseUrl: "https://orders", route: "/remote-orders" }))["embeddedChrome"]).toBeUndefined();
  });
});

describe("the HTTP client", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  test("reads chunked and empty answers, refuses errors, redirects and non-increments", async () => {
    server = createServer((req, res) => {
      if (req.url === "/chunked") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write('{"fragments":');
        res.end("[]}");
      } else if (req.url === "/empty") res.writeHead(204).end();
      else if (req.url === "/redirect") res.writeHead(302, { Location: "http://169.254.169.254/" }).end();
      else if (req.url === "/bad") res.writeHead(200, { "Content-Type": "application/json" }).end("[1]");
      else res.writeHead(500).end("boom");
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const client = new FetchMicroFrontendHttpClient();
    const signal = new AbortController().signal;
    expect(await client.postJson(base + "/chunked", {}, { "X-Ok": "1", Host: "evil", "X-Bad": "a\r\nb" }, signal)).toEqual({ fragments: [] });
    expect(await client.postJson(base + "/empty", {}, {}, signal)).toBeNull();
    await expect(client.postJson(base + "/redirect", {}, {}, signal)).rejects.toThrow(RemoteCallError);
    await expect(client.postJson(base + "/bad", {}, {}, signal)).rejects.toThrow(/Not a UIIncrement/);
    await expect(client.postJson(base + "/fail", {}, {}, signal)).rejects.toThrow(/HTTP 500/);
  });
});

describe("settings", () => {
  test("the options, else the environment, else the defaults", () => {
    const s = settingsFrom({ defaultTimeoutMs: 120, contentRoute: "/c/{key}" }, { MATEU_MICROFRONTENDS_MAX_BUDGET_MS: "900", MATEU_SELF_BASE_URL: "http://localhost:8000/" });
    expect([s.defaultTimeoutMs, s.maxBudgetMs, s.contentRoute, s.contentRemoteId]).toEqual([120, 900, "/c/{key}", "content"]);
    expect(s.selfBaseUrl).toBe("http://localhost:8000");
    expect(settingsFrom({ selfBaseUrl: "http://h/with/path" }, {}).selfBaseUrl).toBeUndefined();
    expect(settingsFrom({ defaultTimeoutMs: -1 }, {}).defaultTimeoutMs).toBe(500);
  });

  test("the settings declare remotes like Java's mateu.remotes properties", () => {
    const settings: Record<string, string> = {
      "mateu.remotes": " props, ,broken,typo ",
      "mateu.remotes.props.base-url": "https://b.com/p",
      "mateu.remotes.props.timeout-ms": "250",
      "mateu.remotes.props.identity": "none",
      "mateu.remotes.broken.base-url": "ftp://b.com",
      "mateu.remotes.typo.base-url": "https://c.com",
      "mateu.remotes.typo.timeout-ms": "soon",
    };
    const declared = remotesFromSettings((k) => settings[k], quiet);
    expect(declared.map((r) => r.id)).toEqual(["props", "broken", "typo"]);
    expect(declared[0]).toEqual({ id: "props", baseUrl: "https://b.com/p", timeoutMs: 250, identity: "none" });
    expect(declared[2]!.timeoutMs).toBeUndefined();
    const registry = new DefaultRemoteRegistry([], declared);
    expect(registry.forUrl("https://b.com/p/q")?.timeoutMs).toBe(250);
    expect(registry.byId("broken")).toBeUndefined();
    expect(remotesFromSettings(() => undefined)).toEqual([]);
    expect(envNameOf("mateu.remotes.my-content.base-url")).toBe("MATEU_REMOTES_MY_CONTENT_BASE_URL");
  });

  test("the environment declares remotes and the explicit ones win", () => {
    const env = { ...process.env };
    try {
      process.env["MATEU_REMOTES"] = "content";
      process.env["MATEU_REMOTES_CONTENT_BASE_URL"] = "https://content.acme.com";
      process.env["MATEU_REMOTES_CONTENT_TIMEOUT_MS"] = "150";
      expect(remotesFromSettings()).toEqual([{ id: "content", baseUrl: "https://content.acme.com", timeoutMs: 150, identity: undefined }]);
      const handler = createSyncHandler(new MateuRegistry([]), { logger: quiet, remotes: [{ id: "content", baseUrl: "https://other.acme.com" }] });
      expect(handler.microFrontends!.registry.byId("content")?.baseUrl).toBe("https://other.acme.com");
    } finally {
      process.env = env;
    }
  });
});
