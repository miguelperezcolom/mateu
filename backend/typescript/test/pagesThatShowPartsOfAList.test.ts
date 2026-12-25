// A closed list and an open page that shows a class of that list too: a class that the page declares works as ever, and
// one that only component() shows needs a route of its own, with access for the people of the page.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { button, EmbeddedView, eyesOnly, Listing, listOf, MateuHttp, objectOf, text, ui, VerticalLayout } from "../src/index.js";

let did: string[] = [];
beforeEach(() => void (did = []));

class Address {
  @text() street = "";
  onHydrated(): void {
    did.push("read");
    this.street = "STREET";
  }
  @button("Check") check(): void {
    did.push("check");
  }
}
class Form {
  @text() id = "";
  onHydrated(): void {
    did.push("read");
  }
  @button("Go") go(): void {
    did.push("go");
  }
}
@ui("/form-of-the-page") class WithARoute extends Form {}
class Row extends Form {
  @objectOf(Address) address = new Address();
  @listOf(Address) others = [new Address()];
  @objectOf(WithARoute) form = new WithARoute();
}
abstract class Lists extends Listing(Row) {
  search(): Row[] {
    return [new Row()];
  }
}
@ui("/recs") class Recs extends Lists {}
@ui("/recs") @eyesOnly({ roles: ["boss"] }) class RecsByRole extends Lists {}
@ui("/customer")
class Customer {
  @objectOf(Address) address = new Address();
}
@ui("/customers-addresses")
class Addresses {
  @listOf(Address) all = [new Address()];
}
@ui("/island")
class Island {
  component(): unknown {
    return new VerticalLayout({ content: [new EmbeddedView(new WithARoute()), new EmbeddedView(new Row())] });
  }
}

describe.each(["role", "recs", "recs/:id"])("a list closed by %s", (closedBy) => {
  const server = (pages: unknown[]) => {
    const specs = mkdtempSync(join(tmpdir(), "pages-"));
    const closed = closedBy === "role" ? "" : `  - {route: '${closedBy}', access: {roles: [boss]}}\n`;
    writeFileSync(join(specs, "routes.yaml"), `type: Routes\nroutes:\n${closed}  - {route: 'form-of-the-page', access: {roles: [clerk, boss]}}\n`);
    const logger = { error: () => {}, warn: () => {}, info: () => {} };
    const http = new MateuHttp([closedBy === "role" ? RecsByRole : Recs, Address, Row, WithARoute, ...pages] as never, { specsDirectory: specs, logger } as never);
    return async (role: string, route: string, type: string, actionId = ""): Promise<number> => {
      did = [];
      const answer = await http.handle({
        method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
        body: JSON.stringify({ route, consumedRoute: "_empty", serverSideType: type, actionId, initiatorComponentId: "x", componentState: { id: "7" }, parameters: {}, appState: {} }),
      } as never);
      return answer.status;
    };
  };

  test.each([["customer", Customer], ["customers-addresses", Addresses]])("an address that the page %s has too", async (at, page) => {
    const ask = server([page]);
    expect(await ask("clerk", `/${at}`, "")).toBe(200);
    expect(await ask("clerk", "", "Address")).toBe(200);
    expect(did).toContain("read");
    expect(await ask("clerk", "", "Address", "check")).toBe(200);
    expect(did).toContain("check");
  });

  test("a form in component(), with a route for the people of the page", async () => {
    const ask = server([Island]);
    expect(await ask("clerk", "/island", "")).toBe(200);
    for (const role of ["clerk", "boss"]) {
      for (const route of ["", "/island", "/form-of-the-page"]) {
        expect(await ask(role, route, "WithARoute")).toBe(200);
        expect(await ask(role, route, "WithARoute", "go")).toBe(200);
        expect(did).toContain("go");
      }
    }
    for (const route of ["", "/island", "/form-of-the-page"])
      for (const action of ["", "go"]) {
        expect(await ask("guest", route, "WithARoute", action)).toBe(403);
        expect(did).toEqual([]);
      }
    // without a route, only for whoever may open the list's records
    expect(await ask("boss", "", "Row", "go")).toBe(200);
    expect(await ask("clerk", "", "Row", "go")).toBe(403);
  });
});
