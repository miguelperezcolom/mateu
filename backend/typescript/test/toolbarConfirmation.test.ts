// What asks before it runs on a crud's toolbars: a plain button does not; one that says so, or has
// its question written, does; the built-in delete still does.
import { describe, expect, test } from "vitest";
import { withRequest } from "../src/core/request.js";
import { actionOptions, createSyncHandler, Crud, listToolbarButton, MateuRegistry, title, ui, viewToolbarButton } from "../src/index.js";

type Json = Record<string, any>;

class AskedBooking {
  id = "";
  guest = "";
}

@ui("/asked")
@title("Bookings")
class AskedBookings extends Crud(AskedBooking) {
  fetch(): AskedBooking[] {
    return [];
  }
  get(id: string): AskedBooking {
    return Object.assign(new AskedBooking(), { id });
  }
  save(): void {}
  delete(): void {}

  @listToolbarButton("Confirm")
  confirm(): void {}

  @listToolbarButton("Cancel all", { confirmationRequired: true })
  cancelAll(): void {}

  @listToolbarButton("Release all") @actionOptions({ confirmationMessage: "The guests will be told." })
  releaseAll(): void {}

  @viewToolbarButton("Resend")
  resend(): void {}

  @viewToolbarButton("Call off", { confirmationRequired: true })
  callOff(): void {}

  @viewToolbarButton("Write off") @actionOptions({ confirmationMessage: "Write it off?" })
  writeOff(): void {}
}

function* walk(n: unknown): Generator<Json> {
  if (Array.isArray(n)) for (const c of n) yield* walk(c);
  else if (n && typeof n === "object") {
    yield n as Json;
    for (const v of Object.values(n)) yield* walk(v);
  }
}

async function asks(route: string, actionId: string): Promise<boolean> {
  const handler = createSyncHandler(new MateuRegistry([AskedBookings]));
  const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route, actionId: "" }))));
  for (const n of walk(inc)) {
    const found = Array.isArray(n["actions"]) ? (n["actions"] as Json[]).find((a) => a?.["id"] === actionId) : undefined;
    if (found) return found["confirmationRequired"] === true;
  }
  throw new Error(`${actionId} is not advertised at ${route}`);
}

describe("what a crud's toolbar asks", () => {
  test("a plain button runs at once", async () => {
    expect(await asks("/asked", "action-on-row-confirm")).toBe(false);
    expect(await asks("/asked/B-1", "action-on-view-resend")).toBe(false);
  });

  test("one that says so, or has its question written, asks", async () => {
    expect(await asks("/asked", "action-on-row-cancelAll")).toBe(true);
    expect(await asks("/asked", "action-on-row-releaseAll")).toBe(true);
    expect(await asks("/asked/B-1", "action-on-view-callOff")).toBe(true);
    expect(await asks("/asked/B-1", "action-on-view-writeOff")).toBe(true);
  });

  test("the built-in delete still asks", async () => {
    expect(await asks("/asked", "delete")).toBe(true);
  });
});
