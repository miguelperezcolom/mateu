// A class that a page, a menu or another list shows, and a button of a closed list's record returns too, stays open.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { app, button, eyesOnly, Listing, MateuHttp, menuItem, text, ui } from "../src/index.js";

let did = 0;
class Piece {
  @text() id = "7";
  @button("Ring") ring(): void {
    did++;
  }
}
class Row extends Piece {}
class OfAMenu extends Piece {}
class OfAPage extends Piece {}
class OfAnotherList extends Piece {}
class Detail extends Piece {
  @button("Menu") openOfAMenu(): OfAMenu {
    return new OfAMenu();
  }
  @button("Page") openOfAPage(): OfAPage {
    return new OfAPage();
  }
  @button("List") openOfAnotherList(): OfAnotherList {
    return new OfAnotherList();
  }
}
abstract class Lists extends Listing(Row) {
  search(): Row[] {
    return [new Row()];
  }
  view(): Detail {
    return new Detail();
  }
}
@ui("/shown") class Open extends Lists {}
@ui("/shown") @eyesOnly({ roles: ["boss"] }) class ByRole extends Lists {}
@ui("/shown-another")
class Another extends Listing(OfAnotherList) {
  search(): OfAnotherList[] {
    return [new OfAnotherList()];
  }
}
@ui("/shown-page")
class APage {
  one = new OfAPage();
}
@ui("/shown-menu")
@app("Menu")
class AMenu {
  @menuItem({ view: OfAMenu }) entry(): void {}
}
const PARTS = [OfAMenu, OfAPage, OfAnotherList];

for (const closedBy of ["nothing", "role", "shown", "shown/:id"])
  test(`closed by ${closedBy}`, async () => {
    const specs = mkdtempSync(join(tmpdir(), "shown-"));
    const at = closedBy.startsWith("shown") ? closedBy : "shown-other";
    writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n  - {route: '${at}', access: {roles: [boss]}}\n`);
    const logger = { error: () => {}, warn: () => {}, info: () => {} };
    const rings = async (elsewhere: unknown[], role: string): Promise<string[]> => {
      const http = new MateuHttp([closedBy === "role" ? ByRole : Open, Detail, ...PARTS, ...elsewhere] as never, { specsDirectory: specs, logger } as never);
      const rang: string[] = [];
      for (const part of PARTS) {
        did = 0;
        await http.handle({
          method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
          body: JSON.stringify({ route: "", consumedRoute: "_empty", serverSideType: part.name, actionId: "ring", initiatorComponentId: "x", componentState: { id: "7" }, parameters: {}, appState: {} }),
        } as never);
        if (did) rang.push(part.name);
      }
      return rang;
    };
    const all = PARTS.map((part) => part.name);
    for (const role of ["boss", "staff"]) expect(await rings([Another, APage, AMenu], role)).toEqual(all);
    // and where nothing else shows it: no method says which class it returns, so it needs a role of its own
    for (const role of ["boss", "staff"]) expect(await rings([], role)).toEqual(all);
  });
