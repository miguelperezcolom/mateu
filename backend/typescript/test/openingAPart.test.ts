// A request that names a class to open it is judged as one that runs something on it, and before anything of it is
// created or read. Java, .NET and Python have the same test (OpeningAPart).
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { button, eyesOnly, Listing, MateuHttp, subresource, text, ui } from "../src/index.js";

const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/opening.json", import.meta.url), "utf8"))["typescript"] as Record<string, string>;
let reads = 0;
/** Loads by the id the request says. */
class Loads {
  @text() id = "";
  @text() told = "";
  onHydrated(): void {
    reads++;
    this.told = `TOLD-${this.id}`;
  }
  @button("Ring") ring(): void {}
}
// not among the classes the application gives: the server knows them only by what holds them
class OfTheDetail extends Loads {}
class OfThePage extends Loads {}
@eyesOnly({ roles: ["boss"] })
class OfThePageForTheBoss extends Loads {}
class Nested extends Loads {}
class OfThePageToo extends Loads {}
class InnerRow extends Loads {}
class Inner extends Listing(InnerRow) {
  search(): InnerRow[] {
    reads++;
    return [new InnerRow()];
  }
  view(): InnerRow {
    reads++;
    return new InnerRow();
  }
}
class Detail extends Loads {
  lazy = new OfTheDetail();
  nested = new Nested();
  @subresource(Inner) inner = undefined;
}
// the rows hold what the detail does: they are what a list of TypeScript declares of its records
class Row extends Detail {}
abstract class Lists extends Listing(Row) {
  search(): Row[] {
    return [new Row()];
  }
  view(): Detail {
    return new Detail();
  }
}
@ui("/opening") class Open extends Lists {}
@ui("/opening") @eyesOnly({ roles: ["boss"] }) class ByRole extends Lists {}
@ui("/opening-page")
class Page {
  lazy = new OfThePage();
  own = new OfThePageForTheBoss();
  nested = new OfThePageToo();
}
@eyesOnly({ roles: ["boss"] })
class ListForTheBoss extends Inner {}
class Holds {
  form = new OfThePageForTheBoss();
  @subresource(ListForTheBoss) list = undefined;
}
@ui("/opening-by-address") class ByAddress extends Holds {}
@ui("/opening-by-role") @eyesOnly({ roles: ["boss"] }) class ByItsRole extends Holds {}
@ui("/opening-anyone")
class Anyone {
  @text() name = "";
}

type Part = [cls: new () => object, at: string[]];
const OF_THE_DETAIL: Part[] = [[OfTheDetail, ["/_level/Detail/lazy"]], [Nested, ["", "/r1", "/r1/edit"]], [Inner, ["", "/r1", "/r1/edit", "/_subresource/Detail/inner"]]];
const OF_THE_PAGE: Part[] = [[OfThePage, ["/_level/Page/lazy"]]];
const file = (kept: string): string => `
layout:
  type: VerticalLayout
  content:
    - {type: FormField, id: lazy, dataType: string${kept}}
    - {type: FormField, id: nested, dataType: string${kept}}
`;

async function opened(role: string, list: Function, closed: string | undefined, parts: Part[], holder?: string): Promise<Set<boolean>> {
  const specs = mkdtempSync(join(tmpdir(), "opening-"));
  const routes = ["opening-none", closed].filter(Boolean).map((at) => `  - {route: '${at}', access: {roles: [boss]}}`);
  if (holder !== undefined) {
    writeFileSync(join(specs, "holder.yaml"), holder);
    routes.push(`  - {route: 'opening-bound', layout: holder.yaml, viewModel: '${Page.name}'}`);
  }
  writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n${routes.join("\n")}\n`);
  const logger = { error: () => {}, warn: () => {}, info: () => {} };
  const http = new MateuHttp([list, Detail, Nested, Inner, Page, OfThePageToo, Anyone] as never, { specsDirectory: specs, logger } as never);
  const out = new Set<boolean>();
  for (const [part, addresses] of parts)
    for (const route of addresses)
      for (const actionId of ["", undefined]) {
        reads = 0;
        const answer = await http.handle({
          method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
          body: JSON.stringify({ route, consumedRoute: "_empty", serverSideType: part.name, actionId, initiatorComponentId: "x", componentState: { id: "7" }, parameters: {}, appState: {} }),
        } as never);
        expect([200, 403]).toContain(answer.status);
        out.add(answer.status === 200);
        if (answer.status === 403) expect(reads).toBe(0);
        else if (part !== Inner) expect(reads).toBeGreaterThan(0);
      }
  return out;
}

describe("opening a class by its name", () => {
  for (const closed of ["nothing", "role", "opening", "opening/:id"])
    test(`what only a list holds goes with it: closed by ${closed}`, async () => {
      const list = closed === "role" ? ByRole : Open;
      const at = closed.startsWith("opening") ? closed : undefined;
      expect(await opened("boss", list, at, OF_THE_DETAIL)).toEqual(new Set([true]));
      expect(await opened("staff", list, at, OF_THE_DETAIL)).toEqual(new Set([closed === "nothing"]));
    });

  const ways: [string, string | undefined, Part[]][] = [
    ["held by an open page", undefined, OF_THE_PAGE],
    ["held by a closed page", "opening-page", OF_THE_PAGE],
    ["held by a closed page, and registered", "opening-page", [[OfThePageToo, ["", "/7"]]]],
    ["held by a closed page, with a role of its own", "opening-page", [[OfThePageForTheBoss, ["/_level/Page/own"]]]],
  ];
  for (const [way, closed, parts] of ways)
    test(way, async () => {
      expect(await opened("boss", Open, closed, parts)).toEqual(new Set([true]));
      expect(await opened("staff", Open, closed, parts)).toEqual(new Set([TABLE[way] === "the same"]));
    });

  for (const kept of ["", ", eyesOnly: {roles: [boss]}"])
    test(`what the file of a page keeps from somebody is not shown to them: ${kept || "nothing kept"}`, async () => {
      expect(await opened("boss", Open, undefined, OF_THE_PAGE, file(kept))).toEqual(new Set([true]));
      expect(await opened("staff", Open, undefined, OF_THE_PAGE, file(kept))).toEqual(new Set([!kept]));
    });

  for (const page of [ByAddress, ByItsRole])
    test(`a role on the class closes what a closed page holds: ${page.name}`, async () => {
      const specs = mkdtempSync(join(tmpdir(), "opening-"));
      writeFileSync(join(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'opening-by-address', access: {roles: [boss]}}\n");
      const http = new MateuHttp([page, OfThePageForTheBoss, ListForTheBoss, Anyone] as never, { specsDirectory: specs, logger: { error: () => {}, warn: () => {}, info: () => {} } } as never);
      const ask = async (role: string, [part, route, actionId, componentState]: [Function, string, string | undefined, object]): Promise<[number, number]> => {
        reads = 0;
        const answer = await http.handle({
          method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
          body: JSON.stringify({ route, consumedRoute: "_empty", serverSideType: part.name, actionId, initiatorComponentId: "x", componentState, parameters: {}, appState: {} }),
        } as never);
        return [answer.status, reads];
      };
      const own = page === ByAddress ? "/opening-by-address" : "/opening-by-role";
      const ways = ([[OfThePageForTheBoss, `/_level/${page.name}/form`], [ListForTheBoss, `/_subresource/${page.name}/list`]] as [Function, string][]).flatMap(([part, at]) =>
        [at, "", "/7", own].flatMap((route) => ["", undefined, "ring", "search"].flatMap((action) => [{ id: "7" }, {}].map((state): [Function, string, string | undefined, object] => [part, route, action, state]))));
      // the role holder reads both, where the page has them
      for (const way of [ways[0]!, ways.find(([part, , action]) => part === ListForTheBoss && action === "search")!]) {
        const [status, read] = await ask("boss", way);
        expect(status).toBe(200);
        expect(read).toBeGreaterThan(0);
      }
      expect(ways.length).toBe(64);
      for (const way of ways) {
        const [status, read] = await ask("staff", way);
        expect([status, read], String(way)).toEqual([403, 0]);
      }
    });
});
