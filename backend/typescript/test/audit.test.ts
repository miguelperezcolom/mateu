// The audit trail (Auditable) beyond the corpus: a Crud gets History at the head of its toolbar,
// a custom label, and the filters-layout rule the history dialog relies on.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { selectFiltersLayout } from "../src/core/crud.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { AuditEntry, Crud, ListingData, ui, type Auditable } from "../src/index.js";

class Note {
  id = "";
  text = "";
}

@ui("/audit-tests/notes")
class AuditedNotes extends Crud(Note) implements Auditable {
  fetch() {
    return [];
  }
  get() {
    return null;
  }
  save() {}
  delete() {}
  historyLabel() {
    return "Changes";
  }
  history() {
    return new ListingData([new AuditEntry(new Date(2026, 0, 1, 8, 0, 5), "ada", "create", "text", null, "hi")], 1, 1);
  }
}

type J = Record<string, any>;
const handler = () => createSyncHandler(new MateuRegistry([AuditedNotes]));
const run = async (rq: J) => JSON.parse(JSON.stringify(await withRequest({}, () => handler().handle(rq as never)))) as J;

function find(node: unknown, type: string): J | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = find(n, type);
      if (hit) return hit;
    }
  } else if (node && typeof node === "object") {
    const o = node as J;
    if (o["type"] === type) return o;
    for (const v of Object.values(o)) {
      const hit = find(v, type);
      if (hit) return hit;
    }
  }
  return undefined;
}

describe("Auditable", () => {
  test("a crud carries its History first on the toolbar, with its own label, and advertises it", async () => {
    const inc = await run({ serverSideType: typeName(AuditedNotes), route: "/audit-tests/notes" });
    const crud = find(inc["fragments"], "Crud")!;
    expect(crud["toolbar"][0]).toEqual({ type: "Button", label: "Changes", actionId: "history" });
    const ssc = find(inc["fragments"], "ServerSide")!;
    expect(ssc["actions"].some((a: J) => a["id"] === "history")).toBe(true);
  });

  test("history opens a dialog; its search answers the trail with seconds kept", async () => {
    const dialog = await run({ serverSideType: typeName(AuditedNotes), route: "/audit-tests/notes", actionId: "history" });
    expect(dialog["fragments"][0]["action"]).toBe("Add");
    const search = await run({ serverSideType: typeName(AuditedNotes), route: "/audit-tests/notes", actionId: "search", componentState: { _mateuAuditHistory: true } });
    const data = search["fragments"][0]["data"]["crud"];
    expect(data["page"]["content"][0]["when"]).toBe("2026-01-01T08:00:05");
    expect(data["groups"]).toEqual([{ value: "2026-01-01T08:00:05", count: 1 }]);
  });
});

describe("filters layout", () => {
  const f = (dataType: string, stereotype = "regular") => ({ dataType, stereotype });
  test("inline up to 4u, drawer from 6 filters or above 8u, popover between", () => {
    expect(selectFiltersLayout([])).toBe("inline");
    expect(selectFiltersLayout([f("date"), f("date")])).toBe("inline");
    expect(selectFiltersLayout([f("string"), f("string")])).toBe("popover");
    expect(selectFiltersLayout([f("string"), f("string"), f("string")])).toBe("drawer");
    expect(selectFiltersLayout(Array.from({ length: 6 }, () => f("bool")))).toBe("drawer");
  });
});
