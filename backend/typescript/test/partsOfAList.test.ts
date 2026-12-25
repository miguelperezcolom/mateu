// conformance/who-sees-what/parts.json: the classes a list declares go with that list. Java, .NET and Python run the
// same table. In TypeScript nothing says which class a method returns: those have a role of their own, or are open.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { app, button, eyesOnly, Listing, listOf, MateuHttp, restOptions, subresource, text, ui } from "../src/index.js";

type Class = new () => object;
const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/parts.json", import.meta.url), "utf8"))["closed by"] as Record<string, Record<string, string>>;
const PORT = 18937;
let did = 0;
let source: Server;

beforeAll(async () => {
  source = createServer((_, answer) => {
    answer.setHeader("content-type", "application/json");
    answer.end('[{"value": "SEVEN", "label": "SEVEN"}]');
  });
  await new Promise<void>((up) => source.listen(PORT, "127.0.0.1", up));
});
afterAll(() => source.close());

class Piece {
  @text() id = "7";
  @text() @restOptions({ url: `http://127.0.0.1:${PORT}/countries`, proxy: true }) country = "";
  @button("Ring") ring(): void {
    did++;
  }
}
class Line extends Piece {}
class Shared extends Piece {}
class Kept extends Piece {}
class InnerRow extends Piece {}
class SelectorRow extends Piece {}
class UsualRow extends Piece {}
class Inner extends Listing(InnerRow) {
  search(): InnerRow[] {
    return [Object.assign(new InnerRow(), { country: "SEVEN" })];
  }
}
// no dialog of a field opens a list in TypeScript: it is one more inside the detail
class Selector extends Listing(SelectorRow) {
  search(): SelectorRow[] {
    return [Object.assign(new SelectorRow(), { country: "SEVEN" })];
  }
}
class Usual extends Listing(UsualRow) {
  search(): UsualRow[] {
    return [Object.assign(new UsualRow(), { country: "SEVEN" })];
  }
}
class Editor extends Piece {}
class Form extends Piece {}
class Opened extends Piece {}
class Range extends Piece {}
class Deep extends Piece {
  back?: Part;
}
class Part extends Piece {
  deep = new Deep();
}
class Detail extends Piece {
  part = new Part();
  @listOf(Line) lines = [new Line()];
  shared = new Shared();
  kept = new Kept();
  @subresource(Inner) inner = undefined;
  @subresource(Selector) chosen = undefined;
  @subresource(Usual) usual = undefined;
  @button("Open") open(): Opened {
    return new Opened();
  }
}
// the rows hold what the detail does: they are what a list of TypeScript declares of its records
class Row extends Detail {}
class Filters extends Piece {
  range = new Range();
}
/** A form that only a button opens. */
class Loose extends Piece {}
@eyesOnly({ roles: ["staff", "boss"] })
class LooseForThem extends Piece {}
@ui("/parts-loose")
class LooseAtARoute extends Piece {}

abstract class Lists extends Listing(Row, { filters: Filters }) {
  search(): Row[] {
    return [new Row()];
  }
  view(): Detail {
    return new Detail();
  }
  edit(): Editor {
    return new Editor();
  }
  save(): string {
    return "7";
  }
  creationForm(): Form {
    return new Form();
  }
  create(): string {
    return "7";
  }
}
@ui("/parts-list") class Open extends Lists {}
@ui("/parts-list") @eyesOnly({ roles: ["boss"] }) class ByRole extends Lists {}

@ui("/parts-anyone")
class Anyone {
  shared = new Shared();
  @subresource(Usual) usual = undefined;
  @button("Loose") loose(): Loose {
    return new Loose();
  }
}
@ui("/parts-kept")
class KeptPage {
  kept = new Kept();
}
@ui("/parts-app")
@app("Parts")
class PartsApp {}

const PARTS: Record<string, Class> = { detail: Detail, editor: Editor, form: Form, row: Row, filters: Filters, part: Part, deep: Deep, line: Line, range: Range, shared: Shared, kept: Kept, inner: Inner, innerrow: InnerRow, selector: Selector, selectorrow: SelectorRow, usual: Usual, opened: Opened };
/** What only `view()`, `edit()`, `creationForm()` or a button returns. */
const RETURNED = ["detail", "editor", "form", "opened"];
const LISTS: Class[] = [Inner, Selector, Usual];
const all = (part: Class): string => (LISTS.includes(part) ? "rows" : "options button");
const CLOSED: Record<string, string | undefined> = { nothing: undefined, role: undefined, address: "parts-list", "record address": "parts-list/:id", "address for a new one": "parts-list/new" };

function server(list: Class, closed?: string): { http: MateuHttp; said: string[] } {
  const specs = mkdtempSync(join(tmpdir(), "parts-"));
  writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n${["parts-kept", closed].filter(Boolean).map((at) => `  - {route: '${at}', access: {roles: [boss]}}\n`).join("")}`);
  const said: string[] = [];
  const logger = { error: () => {}, warn: (what: string) => void said.push(what), info: () => {} };
  const served = [list, ...Object.values(PARTS), Loose, LooseForThem, LooseAtARoute, Anyone, KeptPage, PartsApp];
  return { http: new MateuHttp(served, { specsDirectory: specs, logger } as never), said };
}

async function ask(http: MateuHttp, part: Class, role: string): Promise<string> {
  const run = async (actionId: string, parameters: object): Promise<string> => {
    const answer = await http.handle({
      method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
      body: JSON.stringify({ route: "/parts-anyone", consumedRoute: "_empty", serverSideType: part.name, actionId, initiatorComponentId: "x", componentState: { id: "7" }, parameters, appState: {} }),
    } as never);
    return answer.status === 200 ? String(answer.body) : "";
  };
  if (LISTS.includes(part)) return (await run("search", {})).includes("SEVEN") ? "rows" : "nothing";
  const options = (await run("__restfetch__", { _sourceKind: "options", _sourceId: "country" })).includes("SEVEN");
  did = 0;
  await run("ring", {});
  return [options && "options", did && "button"].filter(Boolean).join(" ") || "nothing";
}

describe("what a list declares goes with it", () => {
  test("each way is asked", () => expect(Object.keys(CLOSED)).toEqual(Object.keys(TABLE)));
  for (const [closedBy, says] of Object.entries(TABLE))
    test(`closed by ${closedBy}`, async () => {
      const { http } = server(closedBy === "role" ? ByRole : Open, CLOSED[closedBy]);
      const given: Record<string, string> = {};
      const expected: Record<string, string> = {};
      for (const [name, part] of Object.entries(PARTS)) {
        expect(await ask(http, part, "boss")).toBe(all(part));
        given[name] = await ask(http, part, "staff");
        expected[name] = (says[name] ?? says["rest"]) === "the same" || RETURNED.includes(name) ? all(part) : "nothing";
      }
      expect(given).toEqual(expected);
    });

  test("a form that only a method returns goes by the role of its own class", async () => {
    const { http, said } = server(ByRole);
    expect(await ask(http, Loose, "staff")).toBe("options button");
    expect(await ask(http, LooseForThem, "staff")).toBe("options button");
    expect(await ask(http, LooseForThem, "guest")).toBe("nothing");
    expect(await ask(http, LooseAtARoute, "staff")).toBe("options button");
    expect(said.filter((what) => what.includes("refused"))).toEqual([]);
  });
});
