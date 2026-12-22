// The busy button's server half (Java's @Action(busyLabel), the .NET/Python BusyLabelTests):
// `busyLabel` on @action / @actionOptions travels trimmed, translated like the button labels and
// omitted when unset or blank; a YAML definition's `actions:` entry takes `busyLabel:` too.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { busyLabelOf, withRequest } from "../src/core/request.js";
import { action, actionOptions, button, createSyncHandler, Crud, listToolbarButton, MateuRegistry, Message, title, ui, viewToolbarButton } from "../src/index.js";

type Json = Record<string, any>;

@ui("/busy-label")
@title("Busy label")
class BusyLabelPage {
  name = "Ada";

  @button() @actionOptions({ busyLabel: "  Saving…  " })
  save(): Message {
    return new Message("Saved");
  }

  @action({ busyLabel: "busy.sending" })
  send(): Message {
    return new Message("Sent");
  }

  @button() @actionOptions({ busyLabel: "   " })
  blank(): Message {
    return new Message("Blank");
  }

  @button()
  plain(): Message {
    return new Message("Plain");
  }
}

const spanish = (t: string) => ({ "busy.sending": "Enviando…", "Saving…": "Guardando…" })[t] ?? t;

class BusyBooking {
  id = "";
  guest = "";
}

@ui("/busy-toolbar")
@title("Bookings")
class BusyBookings extends Crud(BusyBooking) {
  fetch(): BusyBooking[] {
    return [];
  }
  get(id: string): BusyBooking {
    return Object.assign(new BusyBooking(), { id });
  }
  save(): void {}
  delete(): void {}

  @listToolbarButton("Confirm") @actionOptions({ busyLabel: "Confirming…" })
  confirm(): void {}

  @viewToolbarButton("Resend") @actionOptions({ busyLabel: "Sending…" })
  resend(): void {}
}

function* walk(n: unknown): Generator<Json> {
  if (Array.isArray(n)) for (const c of n) yield* walk(c);
  else if (n && typeof n === "object") {
    yield n as Json;
    for (const v of Object.values(n)) yield* walk(v);
  }
}

async function actions(handler: ReturnType<typeof createSyncHandler>, route: string): Promise<Record<string, Json>> {
  const inc = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ route, actionId: "" }))));
  const out: Record<string, Json> = {};
  for (const n of walk(inc)) if (Array.isArray(n["actions"])) for (const a of n["actions"] as Json[]) if (a && a["id"]) out[a["id"]] = a;
  return out;
}

const classActions = (translator?: (t: string) => string) =>
  actions(createSyncHandler(new MateuRegistry([BusyLabelPage]), translator ? { translator } : {}), "/busy-label");

describe("busy label", () => {
  test("a crud's own toolbar buttons carry theirs", async () => {
    const handler = createSyncHandler(new MateuRegistry([BusyBookings]));
    expect((await actions(handler, "/busy-toolbar"))["action-on-row-confirm"]!["busyLabel"]).toBe("Confirming…");
    expect((await actions(handler, "/busy-toolbar/B-1"))["action-on-view-resend"]!["busyLabel"]).toBe("Sending…");
  });

  test("travels trimmed on the action", async () => {
    const a = await classActions();
    expect(a["save"]!["busyLabel"]).toBe("Saving…");
    expect(a["send"]!["busyLabel"]).toBe("busy.sending");
  });

  test("unset or blank is omitted from the wire", async () => {
    const a = await classActions();
    expect("busyLabel" in a["blank"]!).toBe(false);
    expect("busyLabel" in a["plain"]!).toBe(false);
  });

  test("goes through the app translator", async () => {
    const a = await classActions(spanish);
    expect(a["save"]!["busyLabel"]).toBe("Guardando…");
    expect(a["send"]!["busyLabel"]).toBe("Enviando…");
  });

  test("without a request translator the label is kept as written", () => {
    expect(busyLabelOf(" Saving… ")).toBe("Saving…");
    expect(busyLabelOf(undefined)).toBeUndefined();
    expect(busyLabelOf("  ")).toBeUndefined();
    expect(busyLabelOf(42)).toBeUndefined();
  });

  test("a YAML-declared action reads it, translated per request", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mateu-busy-"));
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: people/new, layout: person-new.yaml}\n");
    writeFileSync(
      join(dir, "person-new.yaml"),
      "type: Form\ntitle: New person\ncontent:\n  - {type: Button, label: Save, actionId: save}\n"
        + "actions:\n  - id: save\n    busyLabel: ' Saving… '\n  - id: blank\n    busyLabel: '  '\n  - id: back\n",
    );
    const plain = await actions(createSyncHandler(new MateuRegistry([]), { specsDirectory: dir }), "/people/new");
    expect(plain["save"]!["busyLabel"]).toBe("Saving…");
    expect("busyLabel" in plain["blank"]!).toBe(false);
    expect("busyLabel" in plain["back"]!).toBe(false);
    const translated = await actions(createSyncHandler(new MateuRegistry([]), { specsDirectory: dir, translator: spanish }), "/people/new");
    expect(translated["save"]!["busyLabel"]).toBe("Guardando…");
  });
});
