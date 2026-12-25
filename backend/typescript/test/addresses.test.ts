// conformance/who-sees-what/addresses.json: the address of a record says who may open it, however it is written and
// wherever the request names the record. Java, .NET and Python run the same table.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { finalAddress } from "../src/core/paths.js";
import { app, button, Crud, editableOnlyWhenCreating, integer, InMemoryPresenceStore, Listing, listOf, listToolbarButton, MateuHttp, menuItem, subresource, text, ui, viewToolbarButton, type ActionRequest } from "../src/index.js";

type J = Record<string, any>;
const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/addresses.json", import.meta.url), "utf8")) as J;
const did: string[] = [];

class AddressedExtra {
  @text() note = "";
  @button("Accept") accept(): void {
    did.push("accept");
  }
}

class AddressedRoom {
  @text() id = "";
  @text() name = "";
  extra = new AddressedExtra();
}
const room = (id: string, name: string): AddressedRoom => Object.assign(new AddressedRoom(), { id, name });

class AddressedList extends Crud(AddressedRoom) {
  fetch(): AddressedRoom[] {
    return [room("7", "SEVEN"), room("8", "EIGHT")];
  }
  get(id: string): AddressedRoom {
    return this.fetch().find((r) => r.id === id) as AddressedRoom;
  }
  save(entity: AddressedRoom): void {
    did.push(`save ${entity.id}`);
  }
  delete(id: string): void {
    did.push(`delete ${id}`);
  }
}

@ui("/addressed")
class AddressedRooms extends AddressedList {
  @listToolbarButton("Mark")
  mark(rq: ActionRequest): void {
    did.push(...(rq.selectedRows as AddressedRoom[]).map((r) => `mark ${r.id}`));
  }
  @viewToolbarButton("Approve")
  approve(entity: AddressedRoom): void {
    did.push(`approve ${entity.id}`);
  }
}

class AddressedNested extends AddressedList {}

class AddressedMounted extends AddressedList {}

class AddressedByHand {
  @text() @editableOnlyWhenCreating() id = "";
  @text() name = "";
}

@ui("/addressed-typed")
class AddressedTyped extends Crud(AddressedByHand) {
  fetch(): AddressedByHand[] {
    return [room("7", "SEVEN"), room("8", "EIGHT")];
  }
  get(id: string): AddressedByHand {
    return this.fetch().find((r) => r.id === id) as AddressedByHand;
  }
  save(entity: AddressedByHand): void {
    did.push(`save ${entity.id}`);
  }
  delete(id: string): void {
    did.push(`delete ${id}`);
  }
}

/** The list that finds record 7 under 07, too. */
@ui("/addressed-loose")
class AddressedLoose extends AddressedTyped {
  override get(id: string): AddressedByHand {
    return super.get(id.trim().replace(/^[+0]+/, ""));
  }
}

/** The list that writes its own save and create. */
@ui("/addressed-hand")
class AddressedHand extends Listing(AddressedByHand) {
  search(): AddressedByHand[] {
    return [byHand("7", "SEVEN"), byHand("8", "EIGHT")];
  }
  view(id: string): AddressedByHand | undefined {
    return this.search().find((r) => r.id === id);
  }
  edit(id: string): AddressedByHand | undefined {
    return this.view(id);
  }
  save(editor: AddressedByHand): string {
    did.push(`save ${editor.id}`);
    return editor.id;
  }
  creationForm(): AddressedByHand {
    return new AddressedByHand();
  }
  create(form: AddressedByHand): string {
    did.push(`create ${form.id}`);
    return form.id;
  }
  deleteAllById(ids: string[]): void {
    did.push(...ids.map((id) => `delete ${id}`));
  }
}
/** The list that writes its own save, whose ids are numbers. */
class AddressedNumber {
  @integer() id = 0;
  @text() name = "";
}

@ui("/addressed-numbers")
class AddressedNumbered extends Listing(AddressedNumber) {
  search(): AddressedNumber[] {
    return [7, 8].map((id) => this.view(id)!);
  }
  view(sent: number | string): AddressedNumber | undefined {
    const id = Number(sent);
    return [7, 8].includes(id) ? Object.assign(new AddressedNumber(), { id, name: id === 7 ? "SEVEN" : "EIGHT" }) : undefined;
  }
  edit(id: number | string): AddressedNumber | undefined {
    return this.view(id);
  }
  save(editor: AddressedNumber): number {
    did.push(`save ${editor.id}`);
    return editor.id;
  }
}
const byHand = (id: string, name: string): AddressedByHand => Object.assign(new AddressedByHand(), { id, name });

/** The list with two addresses in the routes file. */
class AddressedTwice extends AddressedList {}

/** The list inside a page. */
class AddressedWithin extends AddressedList {}

@ui("/addressed-page")
class AddressedPage {
  @text() name = "Page";
  @subresource(AddressedWithin) rooms: AddressedWithin | null = null;
}

/** The only address that asks for the role. */
const ALONE: Record<string, string> = { page: "addressed-closed/7", unknown: "addressed-stays/7", tied: "addressed-page/rooms/7", below: "addressed-people/:id/rooms/7", bound: "addressed-folders/:folder/rooms/:id", deep: "addressed-street/houses/:house/rooms/:id", menu: "addressed-front-desk/rooms/:id", served: "addressed-desk/addressed/:id" };
const LISTS: Record<string, [string, string]> = { rooms: ["/addressed", "AddressedRooms"], typed: ["/addressed-typed", "AddressedTyped"], nested: ["/addressed-guests/3/rooms", "AddressedNested"], mounted: ["/addressed-shop/list", "AddressedMounted"], loose: ["/addressed-loose", "AddressedLoose"], byhand: ["/addressed-hand", "AddressedHand"], numbered: ["/addressed-numbers", "AddressedNumbered"], twice: ["/addressed-front/list", "AddressedTwice"], within: ["/_subresource/AddressedPage/rooms", "AddressedWithin"], menus: ["/", "AddressedInMenus"] };

/** The page that only the routes file names. */
class AddressedFolder {
  @subresource(AddressedWithin) rooms: AddressedWithin | null = null;
}

class AddressedHouse {
  @subresource(AddressedWithin) rooms: AddressedWithin | null = null;
}

/** The page whose items show the list. */
@ui("/addressed-street")
class AddressedStreet {
  @listOf(AddressedHouse) houses: AddressedHouse[] = [];
}

/** The list that only a menu shows. */
class AddressedInMenus extends AddressedList {}

@ui("/addressed-front-desk")
@app("Front desk")
class AddressedFrontDesk {
  @menuItem({ view: AddressedInMenus }) rooms(): void {}
}

/** The record whose page shows the list. */
class AddressedPerson {
  @text() id = "";
  @subresource(AddressedWithin) rooms: AddressedWithin | null = null;
}

@ui("/addressed-people")
class AddressedPeople extends Crud(AddressedPerson) {
  fetch(): AddressedPerson[] {
    return [];
  }
  get(): undefined {}
  save(): void {}
  delete(): void {}
}

@ui("/addressed-closed/7")
class AddressedClosed {
  @text() name = "Closed";
}

@ui("/addressed-desk")
@app("Desk", { presence: true })
class AddressedDesk {}

const quiet = { error: () => {}, warn: () => {}, info: () => {} };

async function send(closed: string, who: string, body: J): Promise<{ status: number; body: string }> {
  const specs = mkdtempSync(join(tmpdir(), "addresses-"));
  const id = ({ one: "7", edit: ":id/edit", new: "new" } as Record<string, string>)[closed] ?? ":id";
  mkdirSync(join(specs, "shop"));
  const alone = ALONE[closed];
  if (!alone) writeFileSync(join(specs, "shop", "routes.yaml"), `type: Routes\nbasePath: /addressed-shop\nroutes:\n  - {route: list, viewModel: AddressedMounted}\n  - {route: 'list/${id}', access: {roles: [boss]}}\n`);
  writeFileSync(join(specs, "routes.yaml"), alone ? `type: Routes\nroutes:\n  - {route: '${alone}', access: {roles: [boss]}}\n  - {route: 'addressed-folders/:folder', viewModel: AddressedFolder}\n` : "type: Routes\nroutes:\n" + ["addressed", "addressed-typed", "addressed-loose", "addressed-hand", "addressed-numbers"].map((list) => `  - {route: '${list}/${id}', access: {roles: [boss]}}\n`).join("")
    + ["front", "back"].map((at) => `  - {route: 'addressed-${at}/list', viewModel: AddressedTwice}\n`).join("") + `  - {route: 'addressed-back/list/${id}', access: {roles: [boss]}}\n`
    + `  - {route: 'addressed-guests/:guest/rooms', viewModel: AddressedNested}\n  - {route: 'addressed-guests/:guest/rooms/${id}', access: {roles: [boss]}}\n`);
  const http = new MateuHttp([AddressedRooms, AddressedNested, AddressedMounted, AddressedTyped, AddressedLoose, AddressedHand, AddressedNumbered, AddressedTwice, AddressedWithin, AddressedPage, AddressedClosed, AddressedPeople, AddressedDesk, AddressedFolder, AddressedStreet, AddressedInMenus, AddressedFrontDesk], { specsDirectory: specs, logger: quiet, presenceStore: new InMemoryPresenceStore() } as never);
  const answer = await http.handle({ method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: who, roles: [who] }, body: JSON.stringify(body) } as never);
  return { status: answer.status, body: String(answer.body) };
}

async function ask(closed: string, c: J, who: string, asRecord = false): Promise<{ refused: boolean; shows: boolean; did: string }> {
  did.length = 0;
  const [list, type] = LISTS[c["list"]]!;
  const { status, body } = await send(closed, who, {
    route: c["address"] ?? (c["under"] ? list.replace(/\/$/, "") + c["under"] : list), consumedRoute: "consumed" in c ? c["consumed"] : list, serverSideType: asRecord ? "AddressedRoom" : type, actionId: c["action"] ?? "",
    componentState: c["state"] ?? {}, parameters: c["parameters"] ?? {}, appState: {},
  });
  return { refused: status === 403, shows: body.includes("SEVEN") && !body.includes("EIGHT"), did: did.join(";") };
}

describe("the address of a record says who opens it", () => {
  for (const closed of ["closed", "one", "edit", "new", ...Object.keys(ALONE)])
    for (const c of (TABLE[closed] as J[]).filter((x) => !(x["notIn"] ?? []).includes("typescript")))
      test(`${closed}: ${c["name"]}`, async () => {
        const boss = await ask(closed, c, "boss");
        const staff = await ask(closed, c, "staff");
        expect(boss.refused).toBe(false);
        if (c["shows"]) expect(boss.shows).toBe(true);
        if (c["does"] !== undefined) expect(boss.did).toBe(c["does"]);
        if (c["staff"] === "refused") expect(staff).toEqual({ refused: true, shows: false, did: "" });
        else if (c["staff"] === "allowed") expect(staff).toEqual(boss);
        else {
          expect(staff.shows).toBe(false);
          expect(staff.did).not.toContain("7");
        }
        // no route of this server serves the class of a record, but whoever sends it gets nothing either
        if (c["entity"]) expect((await ask(closed, c, "staff", true)).did).toBe("");
        for (const consumed of ["", "_empty", "/addressed-elsewhere", null]) {
          const varied = { ...c, consumed };
          const again = await ask(closed, varied, "staff");
          if (c["staff"] === "allowed") expect(again).toEqual(await ask(closed, varied, "boss"));
          else {
            expect(again.shows).toBe(false);
            expect(again.did).not.toContain("7");
          }
        }
      });
});

test("an address is read in its final form", () => {
  for (const [sent, final] of TABLE["final"]) expect(finalAddress(sent)).toBe(final);
  expect(finalAddress(null)).toBeNull();
});

test("who may not open a record is not told who is on it", async () => {
  for (const route of TABLE["presence"]["closed"]) {
    const on = (who: string) => send("one", who, { route: "/addressed-desk", serverSideType: "AddressedDesk", actionId: "_presence", parameters: { route, view: "", tab: who, state: "viewing" } });
    expect((await on("boss")).body).toContain(`"key":"${TABLE["presence"]["record"]}|"`);
    expect((await on("staff")).body).not.toContain("PresenceChanged");
  }
});
