// REST sources declared in code: listing rows, form data, buttons and the catalogue. A proxied source's headers and
// body never reach the client.
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, eyesOnly, FormField, Listing, ListingComponent, restAction, restData, restListing, restOptions, restSource, RestSourceCatalogSupplier, typeName, ui, VerticalLayout, type DeclaredRestSource, type RestDataSource, type RestSourceEntry } from "../src/index.js";

type J = Record<string, any>;

class Country {
  code = "";
}

@restSource({ name: "countries", url: "http://127.0.0.1:1/countries", itemsPath: "data", headers: { Authorization: "Bearer ${secret.KEY}" }, proxy: true })
@restSource({ name: "open", url: "https://example.com/open" })
@ui("countries")
@restListing({ source: "countries", rowRoute: "countries/${row.code}" })
class Countries extends Listing(Country) {
  search() {
    return [];
  }
}

let base = "";

@ui("profile")
@restData({ url: "https://example.com/me", resultPath: "profile" })
class Profile {
  @restOptions({ source: "open", headers: { "X-Own": "1" } }) country = "";
  name = "";
  @button() @restAction({ url: "https://example.com/hi", headers: { "X-A": "1" }, successMessage: "Sent" }) send() {}
  @button() @restAction({ url: "/own", proxy: true, headers: { Authorization: "Bearer ${secret.KEY}" }, body: "k=${secret.KEY}" }) call() {}
  @button() @eyesOnly({ roles: ["boss"] }) @restAction({ url: "/own", proxy: true }) boss() {}
}

class More extends RestSourceCatalogSupplier {
  restSources(): RestSourceEntry[] {
    return [{ name: "more", source: { url: "https://example.com/more" } }];
  }
}

@ui("own-header")
class OwnHeader {
  @restOptions({ source: "countries", url: "/own", headers: { Authorization: "Bearer own" } }) country = "";
}

const written: RestDataSource = { url: "/own", proxy: true, headers: { Authorization: "Bearer written-here" }, body: "written-here" };
@ui("tree")
class Tree {
  declaredRestSources(): DeclaredRestSource[] {
    return [{ kind: "options", id: "z", source: written }];
  }
  component() {
    return new VerticalLayout({
      content: [
        new FormField({ fieldId: "z", id: "z", dataType: "string", optionsSource: written } as never),
        new ListingComponent({ id: "l", rowsSource: { ...written } }),
        new FormField({ fieldId: "open", dataType: "string", optionsSource: { url: "https://example.com/open", headers: { "X-Open": "1" } } } as never),
      ],
    });
  }
}

const calls: J[] = [];
let server: Server;
beforeAll(async () => {
  server = createServer((req, res) => {
    calls.push({ url: req.url, auth: req.headers.authorization });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

async function send(cls: Function, route: string, extra: J = {}, options: HandlerOptions = {}): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([Countries, Profile, More, OwnHeader, Tree]), { selfBaseUrl: base, secrets: () => "s3cr3t", ...options });
  return withRequest({}, () => handler.handle({ serverSideType: typeName(cls), route, ...extra })) as Promise<J>;
}

describe("REST sources in code", () => {
  test("a listing names its rows source, a row route and the proxy; nothing secret travels", async () => {
    const text = JSON.stringify(await send(Countries, "countries"));
    expect(text).toContain('"rowsSource":{"ref":"countries"}');
    expect(text).toContain('"rowRoute":"countries/${row.code}"');
    expect(text).toContain('"id":"__restfetch__"');
    expect(text).not.toContain('"type":"OnLoad"');
    expect(text).not.toContain("secret.KEY");
  });

  test("form data, options and buttons", async () => {
    const text = JSON.stringify(await send(Profile, "profile"));
    expect(text).toContain('{"id":"__restdata__","validationRequired":false,"restAction":{"source":{"url":"https://example.com/me","method":"GET"},"resultPath":"profile"}}');
    expect(text).toContain('{"type":"OnLoad","actionId":"__restdata__"}');
    expect(text).toContain('"optionsSource":{"ref":"open","headers":{"X-Own":"1"}}');
    expect(text).toContain('"successMessage":"Sent"');
    expect(text).toContain('"headers":{"X-A":"1"}');
    expect(text).not.toContain("secret.KEY");
  });

  test("a proxied button is called by the server, with the secret; others' buttons are refused", async () => {
    calls.length = 0;
    const answer = await send(Profile, "profile", { actionId: "__restfetch__", parameters: { _sourceKind: "action", _sourceId: "call" } });
    expect(answer.appData._restfetch).toEqual({ ok: true });
    expect(calls).toEqual([{ url: "/own", auth: "Bearer s3cr3t" }]);
    await expect(send(Profile, "profile", { actionId: "__restfetch__", parameters: { _sourceKind: "action", _sourceId: "boss" } })).rejects.toThrow();
    await expect(send(Profile, "profile", { actionId: "__restfetch__", parameters: { _sourceKind: "action", _sourceId: "send" } })).rejects.toThrow(/not a proxied source/);
    expect(calls).toHaveLength(1);
  });

  test("a component's proxied source keeps its headers and body on the server, which uses them", async () => {
    const text = JSON.stringify(await send(Tree, "tree"));
    expect(text).toContain('"optionsSource":{"url":"/own","proxy":true}');
    expect(text).toContain('"rowsSource":{"url":"/own","proxy":true}');
    expect(text).not.toContain("written-here");
    expect(text).toContain('"headers":{"X-Open":"1"}');
    calls.length = 0;
    await send(Tree, "tree", { actionId: "__restfetch__", parameters: { _sourceKind: "options", _sourceId: "z" } });
    expect(calls).toEqual([{ url: "/own", auth: "Bearer written-here" }]);
  });

  test("what a field writes over its proxied catalogue entry wins", async () => {
    calls.length = 0;
    await send(OwnHeader, "own-header", { actionId: "__restfetch__", parameters: { _sourceKind: "options", _sourceId: "country" } });
    expect(calls).toEqual([{ url: "/own", auth: "Bearer own" }]);
  });

  test("the catalogue gathers the decorators, the suppliers and the options", async () => {
    const handler = createSyncHandler(new MateuRegistry([Countries, More]), { restSources: [{ name: "open", source: { url: "https://other" } }] });
    const wire = handler.restSources!.wire();
    expect(wire.map((e) => e["name"])).toEqual(["countries", "open", "more"]);
    expect(wire[1]!["source"]).toMatchObject({ url: "https://other" });
    expect(JSON.stringify(wire)).not.toContain("secret.KEY");
  });
});
