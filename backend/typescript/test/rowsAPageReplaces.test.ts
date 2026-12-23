// What a page's own code does with the rows of a list between two actions: which rows are still known in the next one. Rows
// whose id the user can't see, or that have none, are told only by all that the user sees of them, so that another row never
// gets what the one that was there keeps from the user.
import { expect, test } from "vitest";
import { button, eyesOnly, integer, listOf, Message, readOnlyUnless, text, ui } from "../src/index.js";
import { serve } from "./support/savedServer.js";

const boss = { roles: ["boss"] };
class NoId { @text() name = ""; @eyesOnly(boss) @text() credit = "none"; @readOnlyUnless(boss) @text() lock = "open"; }
class HiddenId { @eyesOnly(boss) @integer() id = 0; @text() name = ""; @eyesOnly(boss) @text() credit = "none"; @readOnlyUnless(boss) @text() lock = "open"; }
class SeenId { @integer() id = 0; @text() name = ""; @eyesOnly(boss) @text() credit = "none"; @readOnlyUnless(boss) @text() lock = "open"; }

const GUESTS: Record<number, NoId> = {
  1: { name: "Ana", credit: "HUSH1", lock: "LK1" }, 2: { name: "Bea", credit: "HUSH2", lock: "LK2" }, 9: { name: "Cid", credit: "HUSH9", lock: "LK9" },
};
type Guest = (number: number, but?: Partial<NoId>) => any;
const of = (cls: new () => object): Guest => (id, but = {}) => Object.assign(new cls(), cls === NoId ? {} : { id }, GUESTS[id], but);
const said = (all: NoId[]) => all.map((r) => `${r.name}/${r.credit}/${r.lock}`).join(" ");

/** What the code leaves in the list. */
const CODE: Record<string, (g: Guest) => any[]> = {
  first: (g) => [g(9), g(2)],
  last: (g) => [g(1), g(9)],
  whole: (g) => [g(9)],
  appended: (g) => [g(1), g(2), g(9)],
  removed: (g) => [g(2)],
  moved: (g) => [g(2), g(1)],
  changed: (g) => [g(1), g(2, { name: "Eve" })],
  rebuilt: (g) => [g(1), g(2)],
  "only its lock": (g) => [g(1), g(2, { credit: "HUSH9", lock: "LK9" })],
};

/** What each row is for staff in the next action. */
const BY_WHAT_THEY_SEE: Record<string, string> = {
  first: "Cid/none/open Bea/HUSH2/LK2",
  last: "Ana/HUSH1/LK1 Cid/none/open",
  whole: "Cid/none/open",
  appended: "Ana/HUSH1/LK1 Bea/HUSH2/LK2 Cid/none/open",
  removed: "Bea/HUSH2/LK2",
  moved: "Bea/HUSH2/LK2 Ana/HUSH1/LK1",
  changed: "Ana/HUSH1/LK1 Eve/none/open",
  rebuilt: "Ana/HUSH1/LK1 Bea/HUSH2/LK2",
  "only its lock": "Ana/HUSH1/LK1 Bea/none/open",
};
const BY_THE_ID: Record<string, string> = {
  ...BY_WHAT_THEY_SEE,
  changed: "Ana/HUSH1/LK1 Eve/HUSH2/LK2",
  "only its lock": "Ana/HUSH1/LK1 Bea/HUSH2/LK2",
};

@ui("/no-id-rows")
class NoIdPage {
  @listOf(NoId) lines = CODE["rebuilt"]!(of(NoId));
  @text() how = "";
  @button() change() {
    this.lines = CODE[this.how]!(of(NoId));
    return this;
  }
  @button() tell() {
    return new Message(said(this.lines));
  }
}

@ui("/hidden-id-rows")
class HiddenIdPage {
  @listOf(HiddenId) lines = CODE["rebuilt"]!(of(HiddenId));
  @text() how = "";
  @button() change() {
    this.lines = CODE[this.how]!(of(HiddenId));
    return this;
  }
  @button() tell() {
    return new Message(said(this.lines));
  }
}

@ui("/seen-id-rows")
class SeenIdPage {
  @listOf(SeenId) lines = CODE["rebuilt"]!(of(SeenId));
  @text() how = "";
  @button() change() {
    this.lines = CODE[this.how]!(of(SeenId));
    return this;
  }
  @button() tell() {
    return new Message(said(this.lines));
  }
}

@ui("/alike-rows")
class AlikeRows {
  @listOf(NoId) lines = [of(NoId)(1), of(NoId)(1, { credit: "HUSH3" }), of(NoId)(2)];
  @listOf(NoId) same = [of(NoId)(1), of(NoId)(1), of(NoId)(2)];
  @button() tell() {
    return new Message(`${said(this.lines)} | ${said(this.same)}`);
  }
}

function linesIn(node: any): any[] | undefined {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node.lines) && "how" in node) return node.lines;
  for (const one of Object.values(node)) {
    const found = linesIn(one);
    if (found) return found;
  }
  return undefined;
}

const KINDS = [[NoIdPage, NoId, "/no-id-rows", BY_WHAT_THEY_SEE], [HiddenIdPage, HiddenId, "/hidden-id-rows", BY_WHAT_THEY_SEE], [SeenIdPage, SeenId, "/seen-id-rows", BY_THE_ID]] as const;

test.each(KINDS.flatMap(([page, cls, route, staff]) => Object.keys(CODE).map((how) => ({ page, cls, route, staff, how }))))("the rows the page left there: $route, $how", async ({ page, cls, route, staff, how }) => {
  const ask = serve([page, cls], {}, {}, page.name);
  for (const role of ["staff", "boss"]) {
    const lines = linesIn(await ask(role, route, "change", { how }))!;
    expect("credit" in lines[0]).toBe(role === "boss");
    const answer = await ask(role, route, "tell", { how, lines });
    expect(answer["messages"][0]["text"]).toBe(role === "staff" ? staff[how] : said(CODE[how]!(of(cls))));
  }
});

test("the ones that look the same", async () => {
  const ask = serve([AlikeRows, NoId], {}, {}, "AlikeRows");
  const rows = [["Ana", "LK1"], ["Ana", "LK1"], ["Bea", "LK2"]].map(([name, lock], i) => ({ name, lock, _rowNumber: i }));
  // nothing tells one from the other, unless what they keep is the same
  expect((await ask("staff", "/alike-rows", "tell", { lines: rows, same: rows }))["messages"][0]["text"]).toBe(
    "Ana/none/open Ana/none/open Bea/HUSH2/LK2 | Ana/HUSH1/LK1 Ana/HUSH1/LK1 Bea/HUSH2/LK2",
  );
});
