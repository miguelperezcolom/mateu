// conformance/who-sees-what/two-lists.json: a class that two lists declare stays open only if the caller can open one of
// the places that declare it. Java, .NET and Python run the same table.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { button, Crud, eyesOnly, Listing, MateuHttp, subresource, text, ui } from "../src/index.js";

type Class = new () => object;
const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/two-lists.json", import.meta.url), "utf8")) as Record<string, string> & { ways: string[] };
let did = 0;

class Piece {
  @text() id = "7";
  @text() name = "";
  @button("Ring") ring(): void {
    did++;
  }
}
const seven = <T extends Piece>(row: T): T => Object.assign(row, { name: "SEVEN" });
class Nested extends Piece {}
class InnerRow extends Piece {}
class Inner extends Listing(InnerRow) {
  search(): InnerRow[] {
    return [seven(new InnerRow())];
  }
}
/** Only a button of the first record opens these: nothing says which class it is. */
class Opened extends Piece {}
@eyesOnly({ roles: ["boss"] })
class OpenedForTheBoss extends Piece {}
class First extends Piece {
  nested = new Nested();
  @subresource(Inner) inner = undefined;
  @button("Open") open(): Opened {
    return new Opened();
  }
  @button("Open, for the boss") openForTheBoss(): OpenedForTheBoss {
    return new OpenedForTheBoss();
  }
}
class Second extends Piece {
  nested = new Nested();
  @subresource(Inner) inner = undefined;
}

function list(at: string, record: typeof First | typeof Second, role: boolean): Class {
  abstract class Rows extends Crud(record as typeof First) {
    fetch(): First[] {
      return [this.get()];
    }
    get(): First {
      return seven(new record() as First);
    }
    save(): void {}
    delete(): void {}
  }
  // the wire names a class by its name: one for each list
  const own = <T extends Function>(cls: T): Class => Object.defineProperty(cls, "name", { value: `${record.name}s` }) as unknown as Class;
  if (role) {
    @ui(at) @eyesOnly({ roles: ["boss"] }) class Closed extends Rows {}
    return own(Closed);
  }
  @ui(at) class Open extends Rows {}
  return own(Open);
}

const PARTS: Record<string, Class> = { inner: Inner, innerrow: InnerRow, nested: Nested };

function server(first: string, second?: string): MateuHttp {
  const specs = mkdtempSync(join(tmpdir(), "two-"));
  const closed = [["two-first", first], ["two-second", second]].flatMap(([at, way]) => (way === "address" ? [at] : way === "record address" ? [`${at}/:id`] : []));
  writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n${["two-other", ...closed].map((at) => `  - {route: '${at}', access: {roles: [boss]}}\n`).join("")}`);
  const lists = [list("/two-first", First, first === "role"), ...(second ? [list("/two-second", Second, second === "role")] : [])];
  const logger = { error: () => {}, warn: () => {}, info: () => {} };
  return new MateuHttp([...lists, First, Second, Nested, InnerRow, Inner, Opened, OpenedForTheBoss] as never, { specsDirectory: specs, logger } as never);
}

async function answers(http: MateuHttp, part: Class, role: string): Promise<boolean> {
  did = 0;
  const answer = await http.handle({
    method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
    body: JSON.stringify({ route: part === Inner ? "/_subresource/First/inner" : "", consumedRoute: "_empty", serverSideType: part.name, actionId: part === Inner ? "search" : "ring", initiatorComponentId: "x", componentState: { id: "7" }, parameters: {}, appState: {} }),
  } as never);
  return part === Inner ? answer.status === 200 && String(answer.body).includes("SEVEN") : did > 0;
}

for (const first of TABLE.ways)
  test(`the first closed by ${first}`, async () => {
    const given: Record<string, boolean> = {};
    const expected: Record<string, boolean> = {};
    for (const second of [undefined, ...TABLE.ways]) {
      const http = server(first, second);
      const open = first === "nothing" || second === "nothing";
      for (const [name, part] of Object.entries(PARTS)) {
        expect(await answers(http, part, "boss")).toBe(true);
        given[`${second}: ${name}`] = await answers(http, part, "staff");
        expected[`${second}: ${name}`] = (open ? TABLE["one of them closed by nothing"] : TABLE["both closed"]) === "the same";
      }
      // what a button of a crud's record opens needs a role of its own
      expect([await answers(http, Opened, "boss"), await answers(http, Opened, "staff")]).toEqual([true, true]);
      expect([await answers(http, OpenedForTheBoss, "boss"), await answers(http, OpenedForTheBoss, "staff")]).toEqual([true, false]);
    }
    expect(given).toEqual(expected);
  });
