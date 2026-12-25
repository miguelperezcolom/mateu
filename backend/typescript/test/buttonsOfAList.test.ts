// A method does not say what it returns: the forms that the buttons of a list open go by the role of their own class.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { button, eyesOnly, listToolbarButton, Listing, MateuHttp, text, ui } from "../src/index.js";

let reads = 0;
class Loads {
  @text() id = "";
  onHydrated(): void {
    reads++;
  }
  @button("Ring") ring(): void {}
}
class Row {
  @text() id = "7";
}
class Detail extends Loads {}
class Untold extends Loads {}
@eyesOnly({ roles: ["staff"] })
class ForStaff extends Loads {}
@ui("/buttons")
class List extends Listing(Row) {
  search(): Row[] {
    return [new Row()];
  }
  view(): Detail {
    return new Detail();
  }
  @listToolbarButton("Untold", { rowsSelectedRequired: false }) untold(): Untold {
    return new Untold();
  }
  @listToolbarButton("For staff", { rowsSelectedRequired: false }) forStaff(): ForStaff {
    return new ForStaff();
  }
}

test("the forms of a list's buttons, with only its records closed", async () => {
  const specs = mkdtempSync(join(tmpdir(), "buttons-"));
  writeFileSync(join(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'buttons/:id', access: {roles: [boss]}}\n");
  const said: string[] = [];
  const logger = { error: () => {}, warn: (...one: unknown[]) => said.push(one.join(" ")), info: () => {} };
  const http = new MateuHttp([List, Untold, ForStaff] as never, { specsDirectory: specs, logger } as never);
  const ask = async (role: string, serverSideType: string, actionId: string, route = ""): Promise<string> => {
    reads = 0;
    const answer = await http.handle({
      method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: role, roles: [role] },
      body: JSON.stringify({ route, consumedRoute: "_empty", serverSideType, actionId, initiatorComponentId: "x", componentState: { id: "7" }, parameters: {}, appState: {} }),
    } as never);
    return `${answer.status} ${reads ? "read" : "nothing"}`;
  };
  await http.handle({ method: "GET", path: "/", headers: {} } as never);
  expect(said.join()).not.toContain("refused");

  // the button itself answers: it is of the list, which is open to them
  expect(await ask("staff", "List", "untold", "/buttons")).toMatch(/^200/);
  for (const action of ["", "ring"]) {
    expect(await ask("staff", "Untold", action)).toBe("200 read");
    expect(await ask("staff", "ForStaff", action)).toBe("200 read");
    expect(await ask("other", "ForStaff", action)).toBe("403 nothing");
    expect(await ask("boss", "Untold", action)).toBe("200 read");
  }
});
