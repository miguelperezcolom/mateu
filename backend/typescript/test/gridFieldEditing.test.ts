// How the rows of a grid field are edited — in their own form or in the row itself — and the words
// the server writes for it.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { Mapper } from "../src/core/mapper/mapper.js";
import { viewFields } from "../src/core/reflection.js";
import { editedInPlace, isBlankRow } from "../src/core/rowEditing.js";
import {
  button, createSyncHandler, detailForm, hidden, hiddenInList, inlineEditing, listOf, lookup, MateuRegistry, max, min, money, multiline,
  onRowSelected, readOnly, required, title, type, ui,
} from "../src/index.js";

type Json = Record<string, any>;

class Line {
  concept = "";
  quantity = 0;
}

class Form {
  // edited in its own form, by declaration
  @detailForm({ position: "right" }) @listOf(Line) formed: Line[] = [];
}

const grid = (name: string, options: ConstructorParameters<typeof Mapper>[0] = {}): Json =>
  (new Mapper(options).mapGridField(viewFields(Form).find((f) => f.name === name)!, new Form(), false) as Json)["metadata"];
const editText = (m: Json) => m["columns"].find((c: Json) => c["id"] === "_select")?.["metadata"]["text"];

describe("editing the rows of a grid field", () => {
  test("the edit button of a row goes through the translator", () => {
    expect(editText(grid("formed"))).toBe("Edit");
    expect(editText(grid("formed", { translator: (t) => (t === "Edit" ? "Editar" : t) }))).toBe("Editar");
  });
});

enum Vat {
  GENERAL = "GENERAL",
  REDUCED = "REDUCED",
}

class Small {
  @hidden() id = "";
  @required() concept = "";
  @min(1) @max(99) quantity = 0;
  @money() price = 0;
  @type(Vat) vat = Vat.REDUCED;
  @type("date") day: string | null = null;
  @readOnly() total = "";
}
class Six {
  a = "";
  b = "";
  c = "";
  d = "";
  e = "";
  f = "";
}
class WithNotes {
  @multiline() notes = "";
}
class WithLookup {
  @lookup() supplier = "";
}
class WithMoment {
  @type("dateTime") at: string | null = null;
}
class NotAllShown {
  concept = "";
  @hiddenInList() internal = "";
}
class Conditional {
  @hidden("state.x") concept = "";
}
class WithButton {
  concept = "";
  @button() go(): void {}
}

const saved: Small[][] = [];

@ui("/row-editing")
@title("Row editing")
class RowEditingForm {
  @listOf(Small) small: Small[] = [];
  @listOf(Six) six: Six[] = [];
  @listOf(WithNotes) notes: WithNotes[] = [];
  @listOf(WithLookup) lookup: WithLookup[] = [];
  @listOf(WithMoment) moment: WithMoment[] = [];
  @listOf(NotAllShown) part: NotAllShown[] = [];
  @listOf(Conditional) conditional: Conditional[] = [];
  @listOf(WithButton) behaviour: WithButton[] = [];
  @inlineEditing() @listOf(Six) declaredInRow: Six[] = [];
  @detailForm({ position: "right" }) @listOf(Small) declaredForm: Small[] = [];
  @onRowSelected("open") @listOf(Small) opens: Small[] = [];

  @button() save(): void {
    saved.push(this.small);
  }
  open(): void {}
}

const inPlace = (name: string) => editedInPlace(new Mapper({}), viewFields(RowEditingForm).find((f) => f.name === name)!);

describe("where the rows of a grid are edited", () => {
  test("a small row of plain fields is edited in place", () => expect(inPlace("small")).toBe(true));

  test.each(["six", "notes", "lookup", "moment", "part", "conditional", "behaviour"])("%s does not fit its cells and keeps its form", (name) =>
    expect(inPlace(name)).toBe(false),
  );

  test("what the app declares wins", () => {
    expect([inPlace("declaredInRow"), inPlace("declaredForm"), inPlace("opens")]).toEqual([true, false, false]);
  });
});

const run = async (actionId: string, rows: Json[], extra: Json = {}): Promise<Json> => {
  saved.length = 0;
  const handler = createSyncHandler(new MateuRegistry([RowEditingForm]));
  return (await handler.handle({
    route: "/row-editing",
    consumedRoute: "/row-editing",
    actionId,
    serverSideType: "RowEditingForm",
    componentState: { small: rows },
    ...extra,
  } as never)) as Json;
};
const row = (concept: string, quantity: unknown, added = false): Json => ({ concept, quantity, vat: "REDUCED", ...(added ? { _initial: { vat: "REDUCED" } } : {}) });

describe("a grid edited in place", () => {
  test("+ appends an empty row and opens no form", async () => {
    const answer = await run("small_add", [row("Room", 2)]);
    expect(answer["fragments"]).toHaveLength(1);
    expect(answer["fragments"][0].component).toBeUndefined();
    const rows = answer["fragments"][0].state.small;
    expect(rows).toHaveLength(2);
    expect([isBlankRow(rows[0]), isBlankRow(rows[1])]).toEqual([false, true]);
  });

  test("the state says whose the list is, and a list action that comes without its list changes nothing", async () => {
    const { server } = JSON.parse(readFileSync(new URL("../../../conformance/client/list-holder.json", import.meta.url), "utf8"));
    const answer = await run("small_add", [row("Room", 2)]);
    expect(answer["fragments"][0].state).toHaveProperty("small" + server.key);
    for (const suffix of ["_add", "_remove", "_move-up", "_move-down"]) {
      expect(server.without).toContain(suffix);
      const without = await run("small" + suffix, [], { componentState: { concept: "Room" } });
      expect(without["messages"][0].variant).toBe("error");
      expect(without["fragments"] ?? []).toEqual([]);
    }
  });

  test("a row can be taken out", async () => {
    const answer = await run("small_remove", [row("Room", 2), row("Bar", 1)], { parameters: { _rowNumber: 0 } });
    expect(answer["fragments"][0].state.small.map((r: Json) => r["concept"])).toEqual(["Bar"]);
  });

  test("a row can be moved", async () => {
    const answer = await run("small_move-up", [row("Room", 2), row("Bar", 1)], { parameters: { _rowNumber: 1 } });
    expect(answer["fragments"][0].state.small.map((r: Json) => r["concept"])).toEqual(["Bar", "Room"]);
  });

  test("saving refuses a broken cell and says which row", async () => {
    const text = await run("save", [row("Room", 2), row("", 0), row("Bar", "")]).then(JSON.stringify, (e) => String(e.message));
    expect(saved).toEqual([]);
    expect(text).toContain("Small 2 · Concept: Cannot be empty");
    expect(text).toContain("Small 2 · Quantity: Must be at least 1");
    expect(text).not.toContain("Small 1");
  });

  test("saving drops the rows left empty", async () => {
    await run("save", [row("Room", 2), row("", null, true), row("", "", true)]);
    expect(saved[0]!.map((r) => r.concept)).toEqual(["Room"]);
  });
});
