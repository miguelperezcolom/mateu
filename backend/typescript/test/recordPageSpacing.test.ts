import { describe, expect, it } from "vitest";
import { ZONE_GAP, dropRepeatedGridLabel } from "../src/core/mapper/mapper.js";
import type { ComponentDto } from "../src/dtos/build.js";

// A back-office record page (the "record page spacing" report, 2026-12) — the TypeScript mirror of
// Java's RecordPageSpacingSyncTest: zoned columns keep a real gutter, and a grid opening a section or
// a tab named like it does not repeat that title as its own label.

const field = (fieldId: string, label: string, stereotype = "grid"): ComponentDto =>
  ({ type: "ClientSide", metadata: { type: "FormField", fieldId, label, stereotype } }) as unknown as ComponentDto;
const labels = (fields: ComponentDto[]) => fields.map((f) => (f as unknown as { metadata: { label: string } }).metadata.label);

describe("record page spacing", () => {
  it("zoned columns keep a 2rem gutter (the zones goldens pin it on the wire)", () => {
    expect(ZONE_GAP).toBe("2rem");
  });

  it("a grid opening a section or tab named like it drops its label", () => {
    expect(labels(dropRepeatedGridLabel([field("services", "Services"), field("x", "X", "regular")], "services "))).toEqual(["", "X"]);
  });

  it("a grid after other fields, or named otherwise, keeps its label", () => {
    expect(labels(dropRepeatedGridLabel([field("note", "Note", "regular"), field("notes", "Notes")], "Notes"))).toEqual(["Note", "Notes"]);
    expect(labels(dropRepeatedGridLabel([field("other", "Lines")], "Other"))).toEqual(["Lines"]);
  });

  it("a tab strip met first stops the search; no title changes nothing", () => {
    const tabs = { type: "ClientSide", metadata: { type: "TabLayout" } } as unknown as ComponentDto;
    expect(labels(dropRepeatedGridLabel([tabs, field("s", "Services")], "Services")).slice(1)).toEqual(["Services"]);
    expect(labels(dropRepeatedGridLabel([field("s", "Services")], ""))).toEqual(["Services"]);
  });
});
