// conformance/who-sees-what/addresses.json: the address of a record says who may open it, however it is written and
// wherever the request names the record. Java, .NET and Python run the same table.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { finalAddress } from "../src/core/paths.js";
import { app, Crud, editableOnlyWhenCreating, InMemoryPresenceStore, listToolbarButton, MateuHttp, text, ui, viewToolbarButton, type ActionRequest } from "../src/index.js";

type J = Record<string, any>;
const TABLE = JSON.parse(readFileSync(new URL("../../../conformance/who-sees-what/addresses.json", import.meta.url), "utf8")) as J;
const did: string[] = [];

class AddressedRoom {
  @text() id = "";
  @text() name = "";
}
const room = (id: string, name: string): AddressedRoom => Object.assign(new AddressedRoom(), { id, name });

@ui("/addressed")
class AddressedRooms extends Crud(AddressedRoom) {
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
  @listToolbarButton("Mark")
  mark(rq: ActionRequest): void {
    did.push(...(rq.selectedRows as AddressedRoom[]).map((r) => `mark ${r.id}`));
  }
  @viewToolbarButton("Approve")
  approve(entity: AddressedRoom): void {
    did.push(`approve ${entity.id}`);
  }
}

class AddressedNested extends AddressedRooms {}

class AddressedMounted extends AddressedRooms {}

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

const LISTS: Record<string, [string, string]> = { rooms: ["/addressed", "AddressedRooms"], typed: ["/addressed-typed", "AddressedTyped"], nested: ["/addressed-guests/3/rooms", "AddressedNested"], mounted: ["/addressed-shop/list", "AddressedMounted"] };

@ui("/addressed-desk")
@app("Desk", { presence: true })
class AddressedDesk {}

const quiet = { error: () => {}, warn: () => {}, info: () => {} };

async function send(closed: string, who: string, body: J): Promise<{ status: number; body: string }> {
  const specs = mkdtempSync(join(tmpdir(), "addresses-"));
  const id = closed === "one" ? "7" : ":id";
  mkdirSync(join(specs, "shop"));
  writeFileSync(join(specs, "shop", "routes.yaml"), `type: Routes\nbasePath: /addressed-shop\nroutes:\n  - {route: list, viewModel: AddressedMounted}\n  - {route: 'list/${id}', access: {roles: [boss]}}\n`);
  writeFileSync(join(specs, "routes.yaml"), "type: Routes\nroutes:\n" + ["addressed", "addressed-typed"].map((list) => `  - {route: '${list}/${id}', access: {roles: [boss]}}\n`).join("")
    + `  - {route: 'addressed-guests/:guest/rooms', viewModel: AddressedNested}\n  - {route: 'addressed-guests/:guest/rooms/${id}', access: {roles: [boss]}}\n`);
  const http = new MateuHttp([AddressedRooms, AddressedNested, AddressedMounted, AddressedTyped, AddressedDesk], { specsDirectory: specs, logger: quiet, presenceStore: new InMemoryPresenceStore() } as never);
  const answer = await http.handle({ method: "POST", path: "/mateu/v3/sync/x", headers: { "content-type": "application/json" }, principal: { name: who, roles: [who] }, body: JSON.stringify(body) } as never);
  return { status: answer.status, body: String(answer.body) };
}

async function ask(closed: string, c: J, who: string): Promise<{ refused: boolean; shows: boolean; did: string }> {
  did.length = 0;
  const [list, type] = LISTS[c["list"]]!;
  const { status, body } = await send(closed, who, {
    route: c["address"] ?? list, consumedRoute: list, serverSideType: type, actionId: c["action"] ?? "",
    componentState: c["state"] ?? {}, parameters: c["parameters"] ?? {}, appState: {},
  });
  return { refused: status === 403, shows: body.includes("SEVEN") && !body.includes("EIGHT"), did: did.join(";") };
}

describe("the address of a record says who opens it", () => {
  for (const closed of ["closed", "one"])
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
