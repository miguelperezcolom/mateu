// A page whose list has rows without a visible id is never refused: the rows left as they were keep what the user is not
// shown, and of the ones nothing tells it is what the class says. It is said in the log.
import { expect, test } from "vitest";
import { button, eyesOnly, listOf, Message, ui } from "../src/index.js";
import { serve } from "./support/savedServer.js";

class LooseRow { open = ""; @eyesOnly({ roles: ["boss"] }) own = "own-new"; }
const rows = () => [..."abcd"].map((x) => Object.assign(new LooseRow(), { open: x, own: `own-${x}` }));
const said = (all: LooseRow[]) => all.map((r) => `${r.open}:${r.own}`).join(" ");

@ui("/loose-rows")
class LooseRows {
  @listOf(LooseRow) lines = rows();
  groups = rows().map((row) => [row]);
  @button() tell() {
    return new Message(`${said(this.lines)} | ${said(this.groups.flat())}`);
  }
}

test.each([
  [[{ open: "a" }, { open: "X" }, { open: "Y" }], "a:own-a X:own-new Y:own-new"],
  [[{ open: "X", _rowNumber: 1 }, { open: "Y", _rowNumber: 1 }, { open: "d", _rowNumber: 3 }], "X:own-new Y:own-new d:own-d"],
  [[{ open: "X", _rowNumber: -1 }, { open: "b" }], "X:own-new b:own-b"],
  [[{ open: "d" }, { open: "a" }], "d:own-d a:own-a"],
  [[{ open: "X" }, { open: "Y" }], "X:own-new Y:own-new"],
])("a page is not refused: %j", async (lines, expected) => {
  const ask = serve([LooseRows, LooseRow], {}, {}, "LooseRows");
  const answer = await ask("staff", "/loose-rows", "tell", { lines, groups: lines.map(({ open }) => [{ open }]) });
  expect(answer["messages"][0]["text"]).toBe(`${expected} | ${expected}`);
});
