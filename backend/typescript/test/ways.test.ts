// conformance/who-sees-what/ways.json: who gets what from a list, by what closes it. Java, .NET and Python run the
// same table.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { app, button, Crud, eyesOnly, MateuHttp, menuItem, restOptions, subresource, text, ui } from "../src/index.js";

type J = Record<string, any>;
type Class = new () => object;
const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/ways.json", import.meta.url), "utf8")).typescript as Record<string, Record<string, string>>;
const did: string[] = [];
const PORT = 18933;
const SOURCE = `http://127.0.0.1:${PORT}`;
let source: Server;

beforeAll(async () => {
  source = createServer((rq, answer) => {
    did.push(`called ${rq.url}`);
    answer.setHeader("content-type", "application/json");
    answer.end('[{"value": "SEVEN", "label": "SEVEN"}]');
  });
  await new Promise<void>((up) => source.listen(PORT, "127.0.0.1", up));
});
afterAll(() => source.close());

class WayExtra {
  @text() note = "";
  @button("Accept") accept(): void {
    did.push("accept");
  }
}

/** A list with one record, a class of its own for it, and what the application serves. */
function wayOf(how: string): { list: Class; record: Class; served: Class[] } {
  class WayRecord {
    @text() id = "";
    @text() name = "";
    @text() @restOptions({ url: `${SOURCE}/countries`, proxy: true }) country = "";
    @text() @restOptions({ url: `${SOURCE}/rooms/\${state.id}`, proxy: true }) room = "";
    extra = new WayExtra();
    @button("Ring") ring(): void {
      did.push("ring");
    }
  }
  const seven = () => Object.assign(new WayRecord(), { id: "7", name: "SEVEN" });
  abstract class Rows extends Crud(WayRecord) {
    fetch(): WayRecord[] {
      return [seven()];
    }
    get(id: string): WayRecord | undefined {
      return id === "7" ? seven() : undefined;
    }
    save(entity: WayRecord): void {
      did.push(`save ${entity.id}`);
    }
    delete(id: string): void {
      did.push(`delete ${id}`);
    }
  }
  if (how === "own") {
    @ui("/way") class WayList extends Rows {}
    return { list: WayList, record: WayRecord, served: [WayList] };
  }
  if (how === "own, role") {
    @ui("/way") @eyesOnly({ roles: ["boss"] }) class WayList extends Rows {}
    return { list: WayList, record: WayRecord, served: [WayList] };
  }
  if (how === "own, role, and a page") {
    @ui("/way") @eyesOnly({ roles: ["boss"] }) class WayList extends Rows {}
    @ui("/way-mine") class WayMine {
      mine = new WayRecord();
    }
    return { list: WayList, record: WayRecord, served: [WayList, WayMine] };
  }
  if (how === "own, role, and a page with a role") {
    @ui("/way") @eyesOnly({ roles: ["boss"] }) class WayList extends Rows {}
    @ui("/way-mine") class WayMine {
      @eyesOnly({ roles: ["boss"] }) mine = new WayRecord();
    }
    return { list: WayList, record: WayRecord, served: [WayList, WayMine] };
  }
  if (how === "own, role, and another list") {
    @ui("/way") @eyesOnly({ roles: ["boss"] }) class WayList extends Rows {}
    @ui("/way-other") class WayOther extends Rows {}
    return { list: WayList, record: WayRecord, served: [WayList, WayOther] };
  }
  class WayList extends Rows {}
  if (how === "page") {
    @ui("/way") class WayPage {
      @subresource(WayList) rows = undefined;
    }
    return { list: WayList, record: WayRecord, served: [WayPage, WayList] };
  }
  if (how === "page, role") {
    @ui("/way") @eyesOnly({ roles: ["boss"] }) class WayPage {
      @subresource(WayList) rows = undefined;
    }
    return { list: WayList, record: WayRecord, served: [WayPage, WayList] };
  }
  if (how === "field, role") {
    @ui("/way") class WayPage {
      @subresource(WayList) @eyesOnly({ roles: ["boss"] }) rows = undefined;
    }
    return { list: WayList, record: WayRecord, served: [WayPage, WayList] };
  }
  if (how === "app") {
    @ui("/way") @app("Way") class WayApp {
      @menuItem({ view: WayList }) rows(): void {}
    }
    return { list: WayList, record: WayRecord, served: [WayApp, WayList] };
  }
  if (how === "app, role") {
    @ui("/way") @app("Way") @eyesOnly({ roles: ["boss"] }) class WayApp {
      @menuItem({ view: WayList }) rows(): void {}
    }
    return { list: WayList, record: WayRecord, served: [WayApp, WayList] };
  }
  @ui("/way") @app("Way") class WayApp {
    @menuItem({ view: WayList }) @eyesOnly({ roles: ["boss"] }) rows(): void {}
  }
  return { list: WayList, record: WayRecord, served: [WayApp, WayList] };
}

@ui("/way-anyone")
class WayAnyone {
  @text() name = "Anyone";
}

// how the list is shown, and the addresses that ask for the role: that one, and the one of the list
const WAYS: Record<string, [string, string?, string?]> = {
  open: ["own"],
  address: ["own", "way"],
  "record address": ["own", "way/:id"],
  role: ["own, role"],
  "role, and an open page shows its record": ["own, role, and a page"],
  "role, and a field for that role shows its record": ["own, role, and a page with a role"],
  "role, and an open list has its records": ["own, role, and another list"],
  "role of the page": ["page, role"],
  "address of the page": ["page", "way"],
  "address of the page, and one of its own for the list": ["page", "way", "way-list"],
  "role of the field": ["field, role"],
  "role of the app": ["app, role"],
  "address of the app": ["app", "way"],
  "role of the menu entry": ["entry, role"],
};

// a menu's list has no address of its own: its records open at /<id>
const ownAddress = (how: string): string => (how.startsWith("own") ? "/way" : /^(page|field)/.test(how) ? "/_subresource/WayPage/rows" : "/7/edit");

const RECORD = { id: "7", name: "X" };
const ASKED: Record<string, { of: "record" | "list"; action: string; state?: J; says?: J }> = {
  button: { of: "record", action: "ring", state: RECORD },
  "nested button": { of: "record", action: "nested-form-action-extra-accept", state: RECORD },
  options: { of: "record", action: "__restfetch__", state: RECORD, says: { _sourceKind: "options", _sourceId: "country" } },
  "options by record": { of: "record", action: "__restfetch__", state: RECORD, says: { _sourceKind: "options", _sourceId: "room" } },
  "options by the list": { of: "list", action: "__restfetch__", state: RECORD, says: { _sourceKind: "options", _sourceId: "room" } },
  rows: { of: "list", action: "search" },
  delete: { of: "list", action: "delete", state: { crud_selected_items: [RECORD] } },
};

async function ask(way: string, asked: (typeof ASKED)[string], role: string, route: string): Promise<string> {
  const [how, closed, own] = WAYS[way]!;
  const { list, record, served } = wayOf(how);
  const specs = mkdtempSync(join(tmpdir(), "ways-"));
  if (closed) writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n  - {route: '${closed}', access: {roles: [boss]}}\n${own ? `  - {route: ${own}, viewModel: WayList, access: {roles: [boss]}}\n` : ""}`);
  const http = new MateuHttp([...served, record, WayAnyone], { specsDirectory: specs, logger: { error: () => {}, warn: () => {}, info: () => {} } } as never);
  did.length = 0;
  const answer = await http.handle({
    method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
    body: JSON.stringify({ route, consumedRoute: route, serverSideType: (asked.of === "list" ? list : record).name, actionId: asked.action, initiatorComponentId: "x", componentState: asked.state ?? {}, parameters: asked.says ?? {}, appState: {} }),
  } as never);
  const body = answer.status === 200 ? String(answer.body) : "";
  return did.length || body.includes("SEVEN") ? `${did.join()}${body.includes("SEVEN") ? " SEVEN" : ""}` : "nothing";
}

describe("what closes a list says who gets what from it", () => {
  test("each way is asked", () => expect(Object.keys(WAYS)).toEqual(Object.keys(TABLE)));
  for (const [way, says] of Object.entries(TABLE))
    for (const [request, asked] of Object.entries(ASKED))
      // the record's form is at the list's own address
      for (const route of request === "options by the list" ? [ownAddress(WAYS[way]![0])] : ["", "/way-anyone"])
        test(`${way}: ${request} at '${route}'`, async () => {
          const boss = await ask(way, asked, "boss", route);
          expect(boss).not.toBe("nothing");
          const expected = says[request] ?? says["rest"];
          expect(await ask(way, asked, "staff", route)).toBe(expected === "the same" ? boss : expected);
        });
});
