// How the rows of a grid field are edited — in their own form or in the row itself — and the words
// the server writes for it.
import { describe, expect, test } from "vitest";
import { Mapper } from "../src/core/mapper/mapper.js";
import { viewFields } from "../src/core/reflection.js";
import { detailForm, listOf } from "../src/index.js";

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
