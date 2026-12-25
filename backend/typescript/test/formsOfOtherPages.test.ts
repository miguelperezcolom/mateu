// The forms, dialogs and drawers of pages that have nothing to do with a closed list keep working, buttons and all.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { button, Crud, Dialog, Drawer, EmbeddedView, eyesOnly, Listing, MateuHttp, text, ui, VerticalLayout, viewToolbarButton } from "../src/index.js";

let ran: string[] = [];
class Form {
  @text() id = "";
  @text() told = "";
  onHydrated(): void {
    this.told = `TOLD-${this.constructor.name}`;
  }
  @button("Go") go(): void {
    ran.push(this.constructor.name);
  }
}
class InADialog extends Form {}
class InADrawer extends Form {}
class InAnIsland extends Form {}
class OfARecord extends Form {}
/** A closed list's button answers it too. */
class Shared extends Form {}
class Detail extends Form {
  @button("Shared") shared(): Shared {
    return new Shared();
  }
}
class Row extends Form {}
class OpenRow extends Form {}

abstract class Lists extends Listing(Row) {
  search(): Row[] {
    return [new Row()];
  }
  view(): Detail {
    return new Detail();
  }
}
@ui("/by-role") @eyesOnly({ roles: ["boss"] }) class ByRole extends Lists {}
@ui("/by-address") class ByAddress extends Lists {}

const inside = (form: Form) => ({ headerTitle: "It", content: new EmbeddedView(form) });
@ui("/page")
class Page {
  @button("Dialog") dialog(): unknown {
    return new Dialog(inside(new InADialog()));
  }
  @button("Drawer") drawer(): unknown {
    return new Drawer(inside(new InADrawer()));
  }
  @button("Shared") shared(): unknown {
    return new Dialog(inside(new Shared()));
  }
}
@ui("/island")
class Island {
  component(): unknown {
    return new VerticalLayout({ content: [new EmbeddedView(new InAnIsland())] });
  }
}
@ui("/crud")
class OpenCrud extends Crud(OpenRow) {
  fetch(): OpenRow[] {
    return [Object.assign(new OpenRow(), { id: "5" })];
  }
  get(id: string): OpenRow {
    return Object.assign(new OpenRow(), { id });
  }
  save(): void {}
  delete(): void {}
  @viewToolbarButton("Drawer") drawer(): unknown {
    return new Drawer(inside(new OfARecord()));
  }
}

const FORMS = [InADialog, InADrawer, InAnIsland, OfARecord, Shared];

test("forms of other pages, with lists closed by role and by the address of their records", async () => {
  const specs = mkdtempSync(join(tmpdir(), "others-"));
  writeFileSync(join(specs, "routes.yaml"), "type: Routes\nroutes:\n  - {route: 'by-address/:id', access: {roles: [boss]}}\n");
  const said: string[] = [];
  const logger = { error: () => {}, warn: (what: string) => void said.push(what), info: () => {} };
  const http = new MateuHttp([ByRole, ByAddress, Page, Island, OpenCrud, Detail, ...FORMS] as never, { specsDirectory: specs, logger } as never);
  const ask = async (route: string, serverSideType: string, actionId: string): Promise<{ status: number; body: string }> => {
    const answer = await http.handle({
      method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: "staff", roles: ["staff"] },
      body: JSON.stringify({ route, consumedRoute: "_empty", serverSideType, actionId, initiatorComponentId: "x", componentState: { id: "5" }, parameters: {}, appState: {} }),
    } as never);
    return { status: answer.status, body: String(answer.body) };
  };
  // each is shown
  for (const [route, type, action, form] of [
    ["/page", "Page", "dialog", "InADialog"], ["/page", "Page", "drawer", "InADrawer"],
    ["/page", "Page", "shared", "Shared"], ["/island", "", "", "InAnIsland"], ["/crud/5", "OpenCrud", "action-on-view-drawer", "OfARecord"],
  ] as const) {
    const answer = await ask(route, type, action);
    expect(answer.status, form).toBe(200);
    expect(answer.body, form).toContain(form);
  }
  // and its button runs, and it opens by its class
  for (const form of FORMS) {
    ran = [];
    expect((await ask("", form.name, "go")).status, form.name).toBe(200);
    expect(ran).toEqual([form.name]);
    const opened = await ask("", form.name, "");
    expect(opened.status, form.name).toBe(200);
    expect(opened.body).toContain(`TOLD-${form.name}`);
  }
  expect(said.join()).not.toContain("refused");
  // while the lists stay closed
  expect((await ask("/by-role", "", "")).status).toBe(403);
  expect((await ask("/by-address/5", "", "")).status).toBe(403);
});
