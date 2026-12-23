// conformance/who-sees-what/places.json, `untouched` and `rows`: whoever may not see or change something and saves
// what they were sent loses nothing of it.
import { expect, test } from "vitest";
import { Crud, eyesOnly, listOf, readOnlyUnless, type, ui } from "../src/index.js";
import { made, PLACES, plain, serve, stateOf, type Ask, type J } from "./support/savedServer.js";

const { untouched: UNTOUCHED, rows: ROWS, anyRoute } = PLACES;
interface Guard { guard: string; class: string; only?: string; hosted?: boolean; files: Record<string, string> }
const GUARDS: Guard[] = [{ guard: "the roles in the code", class: "coded", files: {} }, ...(anyRoute.guards as Guard[]).filter((g) => !g.only && (g.hosted ?? true))];
const HELD = GUARDS.filter((g) => ["page", "coded"].includes(g.class));
const BOSS = { roles: ["boss"] };

class SavedPart { id = ""; open = ""; own = "own-new"; fixed = "fixed-new"; }
@ui("/own-page") class SavedOwnPart extends SavedPart {}
class SavedCodedPart { id = ""; open = ""; @eyesOnly(BOSS) own = "own-new"; @readOnlyUnless(BOSS) fixed = "fixed-new"; }
@ui("/other-page") class SavedOther { name = "other"; }

type Part = SavedPart;
type PartClass = new () => Part;
const partOf = (g: Guard): PartClass => (g.class === "coded" ? SavedCodedPart : g.class === "page" ? SavedPart : SavedOwnPart);
const cases = <T>(guards: Guard[], runs: T[], name: (run: T) => string) => guards.flatMap((g) => runs.map((run) => [g.guard, name(run), g, run] as const));

let saved: any[] = [];

/** A crud of `record`, that has the one `get` makes. */
function crudOf<T extends object>(record: new () => T, get: (id: string) => T | null): any {
  return class extends Crud(record) {
    fetch() { return [get("1")!]; }
    get(id: string) { return get(id); }
    save(one: T) { saved.push(one); }
    delete() {}
  };
}
const routed = (route: string, base: any, name: string): any => {
  const cls = { [name]: class extends base {} }[name]!;
  return (ui(route) as any)(cls, contextOf(cls, name)) ?? cls;
};
const contextOf = (cls: any, name: string): any => ({ kind: "class", name, metadata: (cls[Symbol.metadata] = Object.create(Object.getPrototypeOf(cls)[Symbol.metadata] ?? null)), addInitializer() {} });

const at = (root: any, path: (string | number)[]): any => path.reduce((held, step) => held[step], root);
const shown = (value: any, role: string): any =>
  Array.isArray(value) ? value.map((v) => shown(v, role)) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([k]) => role === "boss" || k !== "own").map(([k, v]) => [k, shown(v, role)])) : value;

/** The change of the case, in what is posted and in what is to be stored. What a nested field edits travels under
 *  its own key too. */
function change(said: J, state: J, expected: J): void {
  if (said["set"]) {
    const [path, value] = said["set"] as [(string | number)[], unknown];
    for (const root of [state, expected]) at(root, path.slice(0, -1))[path.at(-1)!] = value;
    const set = (level: any, rest: (string | number)[]): void => {
      if (!level || typeof level !== "object") return;
      for (let i = 1; i <= rest.length; i++) {
        const key = rest.slice(0, i).join("-");
        if (!(key in level)) continue;
        if (i === rest.length) level[key] = value;
        else set(level[key], rest.slice(i));
      }
    };
    set(state, path);
  }
  if (said["order"]) {
    const [path, order] = said["order"] as [string[], number[]];
    for (const root of [state, expected]) {
      const rows = at(root, path);
      rows.splice(0, rows.length, ...order.map((i) => rows[i]));
    }
  }
  if (said["add"]) {
    const [path, row] = said["add"] as [(string | number)[], J];
    at(state, path).push({ ...row });
    at(expected, path).push({ ...row, ...UNTOUCHED.fresh });
  }
}

test.each(cases(GUARDS, UNTOUCHED.cases as J[], (c) => c["case"]))("not shown, not lost: %s | %s", async (_g, _c, guard, said) => {
  const part = partOf(guard);
  class SavedMiddle { note = ""; @type(part) held: Part | null = null; }
  class SavedGroup { id = ""; @listOf(part) many: Part[] = []; }
  class SavedRecord {
    id = "";
    name = "";
    @type(part) held: Part | null = null;
    @listOf(part) rows: Part[] = [];
    @type(SavedMiddle) mid: SavedMiddle | null = null;
    byKey: Record<string, Part> = {};
    @type(part) gone: Part | null = null;
    @listOf(SavedGroup) groups: SavedGroup[] = [];
    table: Part[][] = [[new part()]];
  }
  const record = UNTOUCHED.record;
  const stored = () => Object.assign(new SavedRecord(), {
    id: record.id, name: record.name, held: made(part, record.held), rows: record.rows.map((r: J) => made(part, r)),
    mid: Object.assign(new SavedMiddle(), { note: record.mid.note, held: made(part, record.mid.held) }),
    byKey: Object.fromEntries(Object.entries(record.byKey).map(([k, v]) => [k, made(part, v as J)])),
    groups: record.groups.map((g: J) => Object.assign(new SavedGroup(), { id: g["id"], many: g["many"].map((r: J) => made(part, r)) })),
    table: record.table.map((row: J[]) => row.map((r) => made(part, r))),
  });
  const crud = routed("/saved", crudOf(SavedRecord, (id) => (id === "1" ? stored() : null)), "SavedCrud");
  const ask = serve([crud, SavedPart, SavedOwnPart, SavedOther], guard.files, { "{page}": "SavedPart", "{class}": part.name }, "SavedCrud");
  for (const role of ["staff", "boss"]) {
    const answer = await ask(role, "/saved/1/edit", "");
    expect(JSON.stringify(answer).includes("own-")).toBe(role === "boss");
    const state = stateOf(answer);
    const expected = structuredClone(record);
    // no form of its own: a client that says it says what it was shown of it
    for (const key of ["byKey", "table"]) state[key] ??= shown(expected[key], role);
    const [path] = (said["set"] ?? said["order"] ?? said["add"] ?? [["id"]]) as [string[]];
    if (!(path[0]! in state) || (path[0] === "mid" && !("held" in state["mid"]))) {
      expect(part).toBe(SavedOwnPart); // a routed view in a field is an island: the record's form says nothing of it
      continue;
    }
    change(said, state, expected);
    if (role === "boss" && said["add"]) at(expected, said["add"][0]).splice(-1, 1, said["add"][1]); // theirs is stored as they send it
    saved = [];
    const done = await ask(role, "/saved/1/edit", "save", state);
    expect(saved.length, JSON.stringify(done).slice(0, 600)).toBe(1);
    expect(plain(saved[0]), role).toEqual(expected);
  }
});

class SavedLine { open = ""; own = "own-new"; fixed = "fixed-new"; }
class SavedCodedLine { open = ""; @eyesOnly(BOSS) own = "own-new"; @readOnlyUnless(BOSS) fixed = "fixed-new"; }
class SavedMoreLine { open = ""; more = ""; own = "own-new"; fixed = "fixed-new"; }
class SavedCodedMoreLine { open = ""; more = ""; @eyesOnly(BOSS) own = "own-new"; @readOnlyUnless(BOSS) fixed = "fixed-new"; }

function document(line: new () => object, rows: J[], guard: Guard): Ask {
  class SavedDocument { id = ""; name = ""; @listOf(line as never) lines: object[] = []; }
  const crud = routed("/saved-lines", crudOf(SavedDocument, () => Object.assign(new SavedDocument(), { id: "1", name: "REC", lines: rows.map((r) => made(line, r)) })), "SavedLines");
  return serve([crud, line], guard.files, { "{page}": line.name }, "SavedLines");
}

test.each(cases(HELD, UNTOUCHED.noId.runs as J[], (r) => r["case"]))("rows without an id: %s | %s", async (_g, _c, guard, run) => {
  const rows = UNTOUCHED.noId.rows as J[];
  const ask = document(guard.class === "coded" ? SavedCodedLine : SavedLine, rows, guard);
  for (const role of ["staff", "boss"]) {
    const state = stateOf(await ask(role, "/saved-lines/1/edit", ""));
    const drawn = state["lines"] as J[];
    state["lines"] = (run["rows"] as [number, J?][]).map(([i, says]) => ({ ...drawn[i], ...says }));
    saved = [];
    const answer = JSON.stringify(await ask(role, "/saved-lines/1/edit", "save", state));
    if (run["refused"] && role === "staff") {
      expect(saved).toEqual([]);
      expect(answer).toContain("can't be told apart");
      continue;
    }
    expect(saved.length, answer.slice(0, 600)).toBe(1);
    expect(plain(saved[0]).lines, role).toEqual((run["rows"] as [number, J?][]).map(([i, says]) => ({ ...rows[i], ...says })));
  }
});

test.each(cases(HELD, ROWS.cases as J[], (c) => c["case"]))("which row is which: %s | %s", async (_g, _c, guard, said) => {
  const ask = document(guard.class === "coded" ? SavedCodedMoreLine : SavedMoreLine, ROWS[said["twins"] ? "twins" : "stored"], guard);
  for (const role of ["staff", "boss"]) {
    saved = [];
    const answer = JSON.stringify(await ask(role, "/saved-lines/1/edit", "save", { id: "1", lines: said["posted"] }));
    if (role === "staff" && said["refused"]) {
      expect(saved).toEqual([]);
      expect(answer).toContain(ROWS.message);
      continue;
    }
    expect(saved.length, answer.slice(0, 600)).toBe(1);
    const rows = saved[0].lines as SavedLine[];
    if (role === "staff") expect(rows.map((r) => `${r.open}/${r.own}/${r.fixed}`)).toEqual(said["saved"]);
    else {
      expect(rows.map((r) => r.open)).toEqual(said["posted"].map((r: J) => r["open"]));
      (said["posted"] as J[]).forEach((r, i) => "own" in r && expect(rows[i]!.own).toBe(r["own"]));
    }
  }
});

class SavedKept extends SavedPart {}
class SavedSub extends SavedKept { extra = ""; }
class SavedSubSub extends SavedSub {}
class SavedCodedSub extends SavedCodedPart { extra = ""; }
class SavedCodedSubSub extends SavedCodedSub {}

test.each(HELD.map((g) => [g.guard, g] as const))("what a class inherits is still kept: %s", async (_g, guard) => {
  const said = UNTOUCHED.inherited;
  const [top, sub, last] = (guard.class === "coded" ? [SavedCodedPart, SavedCodedSub, SavedCodedSubSub] : [SavedKept, SavedSub, SavedSubSub]) as [PartClass, PartClass, PartClass];
  class SavedDocument { id = ""; name = ""; @type(top) held: Part | null = null; @listOf(top) lines: Part[] = []; }
  const family = routed("/savedfamily", crudOf(SavedDocument, () => Object.assign(new SavedDocument(), { id: "1", name: "REC", held: made(last, said.held), lines: [top, sub, last].map((cls, i) => made(cls, said.lines[i])) })), "SavedFamily");
  const subs = routed("/savedsubs", crudOf(sub, () => made(sub, said.record)), "SavedSubs");
  const ask = serve([family, subs, top, sub, last], { ...guard.files, ...said.sub }, { "{page}": top.name, "{sub}": sub.name }, "");
  const forged: J = { open: "changed", own: "forged", fixed: "forged", extra: "forged" };
  const stored = (row: J, role: string): J => ({ ...row, ...Object.fromEntries(Object.entries(forged).filter(([k]) => k in row && (role === "boss" || k === "open"))) });
  for (const role of ["staff", "boss"]) {
    const answers = [];
    for (const [path, action] of [["/savedfamily/1/edit", ""], ["/savedfamily/1", ""], ["/savedsubs", "search"], ["/savedsubs/5/edit", ""], ["/savedsubs/5", ""]] as const) answers.push(await ask(role, path, action));
    expect(answers.map((a) => JSON.stringify(a).includes("own-"))).toEqual(answers.map(() => role === "boss"));
    const state: J = Object.fromEntries(Object.entries(stateOf(answers[0])).filter(([k]) => !k.startsWith("held-")));
    Object.assign(state["held"], forged);
    state["lines"] = state["lines"].map((row: J, i: number) => ({ ...row, ...(i ? forged : { ...forged, extra: undefined }) }));
    saved = [];
    let answer = await ask(role, "/savedfamily/1/edit", "save", state);
    expect(saved.length, JSON.stringify(answer).slice(0, 600)).toBe(1);
    expect(saved[0].held.constructor).toBe(last);
    expect(plain(saved[0].held)).toEqual(stored(said.held, role));
    if (role === "staff") {
      expect(saved[0].lines.map((r: object) => r.constructor)).toEqual([top, sub, last]);
      expect(plain(saved[0].lines)).toEqual(said.lines.map((r: J) => stored(r, role)));
    } else expect(saved[0].lines.map((r: Part) => [r.open, r.own, r.fixed])).toEqual(said.lines.map(() => ["changed", "forged", "forged"]));
    saved = [];
    answer = await ask(role, "/savedsubs/5/edit", "save", { ...said.record, ...forged });
    expect(saved.length, JSON.stringify(answer).slice(0, 600)).toBe(1);
    expect(plain(saved[0])).toEqual(stored(said.record, role));
  }
});

test.each(HELD.map((g) => [g.guard, g] as const))("nobody finds a row by what it does not show them: %s", async (_g, guard) => {
  const said = UNTOUCHED.inherited;
  const [top, sub] = (guard.class === "coded" ? [SavedCodedPart, SavedCodedSub] : [SavedKept, SavedSub]) as [PartClass, PartClass];
  for (const [declared, real] of [[top, top], [top, sub], [sub, sub]] as const) {
    const crud = routed("/savedsearch", crudOf(declared, () => made(real, { id: "5", open: "o5", own: "own-5", fixed: "fixed-5" })), "SavedSearch");
    const ask = serve([crud, top, sub], { ...guard.files, ...said.sub }, { "{page}": top.name, "{sub}": sub.name }, "SavedSearch");
    for (const role of ["staff", "boss"])
      for (const asked of [{ searchText: "own-5" }, { own: "own-5" }]) {
        const found = JSON.stringify(await ask(role, "/savedsearch", "search", asked)).includes('"open":"o5"');
        if (role === "boss" || "searchText" in asked) expect(found, `${role} ${JSON.stringify(asked)}`).toBe(role === "boss");
      }
  }
});

test.each(cases(GUARDS, // this backend saves no row of a listing in place, and has no save and next
  (UNTOUCHED.itself.runs as string[]).filter((r) => r === "save" || r === "create"), (r) => r))("the record of a crud: %s | %s", async (_g, _c, guard, run) => {
  const part = partOf(guard);
  const record = UNTOUCHED.itself.record as J;
  const base = crudOf(part, (id) => (id === "1" ? made(part, record) : null));
  const crud = routed("/itself", base, "SavedItself");
  const ask = serve([crud, SavedPart, SavedOwnPart, SavedOther], guard.files, { "{page}": "SavedPart", "{class}": part.name }, "SavedItself");
  const sent = { ...record, open: "changed", own: "forged", fixed: "forged" };
  for (const role of ["staff", "boss"]) {
    saved = [];
    const answer = await ask(role, run === "create" ? "/itself/new" : "/itself/1/edit", "save", run === "create" ? { ...sent, id: "2" } : sent);
    expect(saved.length, JSON.stringify(answer).slice(0, 600)).toBe(1);
    const kept = run === "create" ? UNTOUCHED.fresh : record;
    expect([saved[0].open, saved[0].own, saved[0].fixed], role).toEqual(["changed", ...(role === "boss" ? ["forged", "forged"] : [kept.own, kept.fixed])]);
  }
});
