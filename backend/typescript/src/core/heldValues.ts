// What a request says of an object, laid over the one the server has.
//
// What the caller may not read is not sent to them, and what they may not change is not theirs to say: a class
// says it (`eyesOnly`, `readOnlyUnless`, `disabledUnless`), or a definition file that is of the class. A value with
// something like that inside, at any depth, is never taken whole from the request. Each object is laid over the
// server's: a field over the object there, a map key by key, a list row by row (`rowsOver`).
import { hasRowActions } from "./rowButtons.js";
import type { Json } from "../dtos/build.js";
import { UserFacingException } from "../uidl/messages.js";
import { classMarker } from "../uidl/meta.js";
import { mayWriteField } from "./fieldAccess.js";
import type { Mapper } from "./mapper/mapper.js";
import { canonical } from "./pageScope.js";
import { isComponent, viewFields, type FieldInfo, type FieldType } from "./reflection.js";
import { currentRequest } from "./request.js";
import { fromWire, toWire } from "./values.js";

/** The refusal when the rows of a list say too little to know which stored one each is. */
export const rowsUnclear = (name: string): string => `The rows of ${name} can't be told apart. Reload the page and change them one at a time.`;

const saidUnclear = new Set<unknown>();

/** The state of a page is never refused: said once per class. */
function unclearInAPage(cls: Function | undefined): void {
  if (saidUnclear.has(cls)) return;
  saidUnclear.add(cls);
  currentRequest().logger?.warn(
    `A list of ${cls?.name ?? "objects"} in a page says no id, and its rows can't be told apart: what the user may not change of the ones they changed is what the class says. Give the rows a visible id. (Said once per class.)`,
  );
}

/** What the name of a list has after it in the key that says the class of its rows. The state of whatever holds a list
 *  has one for each: the web client knows by it that the list's own actions are its holder's, and sends that state. */
export const ROW_CLASS = "_rowClass";

type Ask = (f: FieldInfo, owner: Function) => boolean;

/** Whether the field is the caller's: to see and to change. */
const theirs = (mapper: Mapper): Ask => (f, owner) => mayWriteField(f, owner) && mapper.permitted(f);

/** Whether no form lets anybody write the field of a record, a row or an object inside one: a read-only one, one hidden
 *  with no condition, one the form of an existing object (or of a new one: `isNew`) doesn't have. The version stays the
 *  client's (the save compares it), and so does what the server generated for a new object. `byForm` false: not what
 *  `hiddenInCreate` and `hiddenInEditor` say. */
export function fixed(f: FieldInfo, cls: Function, isNew: boolean, byForm = true): boolean {
  if (f.has("version") || (isNew && f.has("generatedValue"))) return false;
  const hidden = f.marker<unknown>("hidden");
  return (
    f.has("readOnly") || classMarker<boolean>(cls, "readOnly") === true ||
    (hidden !== undefined && (typeof hidden !== "string" || !hidden.trim())) ||
    (byForm && f.has(isNew ? "hiddenInCreate" : "hiddenInEditor")) ||
    (!isNew && (f.has("generatedValue") || f.has("editableOnlyWhenCreating")))
  );
}

/** Only in what is being saved: in the state of a page nothing says so, and it comes back from the browser as it was sent. */
const saves = (): boolean => currentRequest().saves !== undefined;
const noForms = (f: FieldInfo, cls: Function, isNew: boolean, byForm = true): boolean =>
  saves() && !chosen && !currentRequest().binding?.serverSays && fixed(f, cls, isNew || currentRequest().saves === "new", byForm);

/** Whether what is bound is an object chosen among others: another one is another object, and comes whole. */
let chosen = false;
export function whetherChosen<T>(whole: boolean, work: () => T): T {
  const before = chosen;
  chosen = whole;
  try {
    return work();
  } finally {
    chosen = before;
  }
}
export function bindEach(fields: FieldInfo[], bind: (f: FieldInfo, within: boolean) => void): void {
  const before = chosen;
  try {
    for (const f of fields) {
      chosen = before || f.has("lookup");
      bind(f, before);
    }
  } finally {
    chosen = before;
  }
}

/** The names of what no form of an object of the class writes (a new one, or one that was there). `inForm`: it is drawn
 *  as part of the record's form, so one that is not there yet is in the form of an existing record. */
export function fixedIn(cls: Function, isNew: boolean, inForm = false): Set<string> {
  const byForm = !(inForm && isNew && currentRequest().saves !== "new");
  return new Set(viewFields(cls).filter((f) => noForms(f, cls, isNew, byForm)).map((f) => f.name));
}

/** Whether the field of an object that was there is the caller's, and some form writes it. */
const own = (mapper: Mapper): Ask => (f, owner) => theirs(mapper)(f, owner) && !noForms(f, owner, false);

const inAForm: Ask = (f, owner) => !noForms(f, owner, false) && !noForms(f, owner, true);

const isPlainMap = (value: unknown): value is Json => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
};

/** The class of an object of the application; undefined for anything else. */
function classOf(value: unknown): Function | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value) || isPlainMap(value) || isComponent(value)) return undefined;
  if (value instanceof Date || value instanceof Map || value instanceof Set || ArrayBuffer.isView(value)) return undefined;
  return (value as object).constructor;
}

const typeIn = (type: FieldType | undefined): Function | undefined => (type?.kind === "class" ? type.cls : type?.kind === "list" ? typeIn(type.of) : undefined);

function declares(type: Function | undefined, ask: Ask, seen: Set<Function>): boolean {
  if (!type || seen.has(type)) return false;
  seen.add(type);
  return viewFields(type).some((f) => !ask(f, type) || declares(typeIn(f.type), ask, seen));
}

function has(value: unknown, ask: Ask, seen: Set<object>, clear: Set<Function>): boolean {
  if (typeof value !== "object" || value === null || value instanceof Date || seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) return value.some((v) => has(v, ask, seen, clear));
  if (isPlainMap(value)) return Object.values(value).some((v) => has(v, ask, seen, clear));
  const cls = classOf(value);
  if (!cls) return false;
  if (!clear.has(cls)) {
    if (declares(cls, ask, new Set())) return true;
    clear.add(cls);
  }
  return viewFields(cls).some((f) => has((value as Json)[f.name], ask, seen, clear));
}

/** Whether a value holds, at any depth, something the caller may not read or change: by the class its type names,
 *  or by the real ones of what the server has there. */
export function keeps(mapper: Mapper, type: FieldType | undefined, held: unknown): boolean {
  // the rows of a list with buttons keep the server's buttons
  if (type?.kind === "list" && type.of.kind === "class" && hasRowActions(type.of.cls)) return true;
  if (keepsFromThem(mapper, type, held)) return true;
  return saves() && (declares(typeIn(type), inAForm, new Set()) || has(held, inAForm, new Set(), new Set()));
}

/** The same, only what this caller may not read or change. */
function keepsFromThem(mapper: Mapper, type: FieldType | undefined, held: unknown): boolean {
  if (currentRequest().binding?.serverSays) return false;
  return declares(typeIn(type), theirs(mapper), new Set()) || has(held, theirs(mapper), new Set(), new Set());
}

/** Whether something the server has there, at any depth, is of another class than the one its type names (a subclass,
 *  or any where it names none): a request cannot say which, nor what is only of it. `named`: only where it names one. */
export function ofOtherClass(type: FieldType | undefined, held: unknown, named = false, seen = new Set<object>()): boolean {
  if (typeof held !== "object" || held === null || seen.has(held)) return false;
  seen.add(held);
  const of = type?.kind === "list" ? type.of : undefined;
  if (Array.isArray(held)) return held.some((one) => ofOtherClass(of, one, named, seen));
  if (isPlainMap(held)) return Object.values(held).some((one) => ofOtherClass(undefined, one, named, seen));
  const cls = classOf(held);
  if (!cls) return false;
  const declared = type?.kind === "class" ? type.cls : undefined;
  if (declared ? cls !== declared : !named) return true;
  return viewFields(cls).some((f) => ofOtherClass(f.type, (held as Json)[f.name], named, seen));
}

/** A value on its way out, in which the objects say only what the caller may read. In a list that keeps something
 *  from them, or has rows of a subclass, each row says the place it has, so that it is known again when it comes back. What keeps nothing goes
 *  as `plain` says it. */
export function readable(mapper: Mapper, type: FieldType | undefined, value: unknown, plain: (value: unknown) => unknown, depth = 0): unknown {
  if (typeof value !== "object" || value === null || value instanceof Date) return plain(value);
  if (!has(value, theirs(mapper), new Set(), new Set()) && !ofOtherClass(type, value, true)) return plain(value);
  if (depth > 32) return null; // a cycle, or a structure no screen draws
  const of = type?.kind === "list" ? type.of : undefined;
  if (Array.isArray(value)) return numbered(value.map((v) => readable(mapper, of, v, (w) => toWire(of, w), depth + 1)));
  if (isPlainMap(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, readable(mapper, undefined, v, (w) => toWire(undefined, w), depth + 1)]));
  const out: Json = {};
  for (const f of viewFields(classOf(value)!)) {
    if (mapper.permitted(f)) out[f.name] = readable(mapper, f.type, (value as Json)[f.name], (w) => toWire(f.type, w), depth + 1);
  }
  return out;
}

function numbered(rows: unknown[]): unknown[] {
  return rows.map((row, i) => (isPlainMap(row) ? { ...row, _rowNumber: i } : row));
}

/** The rows of a list of a form, each as the caller may read it. */
export function gridRows(mapper: Mapper, f: FieldInfo, value: unknown): Json[] {
  const rows = ((value as unknown[]) ?? []).map((item) => mapper.rowMap(mapper.gridRowType(f)!, item));
  return keeps(mapper, f.type, value) || ofOtherClass(f.type, value) ? (numbered(rows) as Json[]) : rows;
}

/** An object of the class as the server makes it; null when it asks for values. */
export function made(cls: Function | undefined): object | null {
  try {
    return cls ? new (cls as new () => object)() : null;
  } catch {
    return null;
  }
}

/** Whether `state` is what the form of an object that is not there is drawn with: its class's defaults. */
export function saysNothing(mapper: Mapper, state: Json, cls: Function): boolean {
  const fresh = made(cls);
  const said = Object.entries(state).filter(([k]) => !k.startsWith("_"));
  if (!fresh || !said.length) return false;
  const shown = mapper.formInitialData(cls, fresh);
  const drawn = (key: string) => key.split("-").reduce<unknown>((at, step) => (at as Json | null | undefined)?.[step], shown);
  return said.every(([key, value]) => !value || canonical(value) === canonical(drawn(key)));
}

/** What an object keeps from the caller, at any depth, as one text: also the class it is of and what is only of it,
 *  where another is declared. */
function keptBy(mapper: Mapper, value: unknown, type?: FieldType, depth = 0): string {
  if (typeof value !== "object" || value === null || depth > 32) return "";
  const join = (parts: (readonly [string, string])[]): string => (parts.some(([, kept]) => kept) ? JSON.stringify(parts.filter(([, kept]) => kept)) : "");
  if (Array.isArray(value)) return join(value.map((v, i) => [String(i), keptBy(mapper, v, type?.kind === "list" ? type.of : undefined, depth + 1)] as const));
  if (isPlainMap(value)) return join(Object.entries(value).map(([k, v]) => [k, keptBy(mapper, v, undefined, depth + 1)] as const));
  const cls = classOf(value);
  if (!cls) return "";
  const declared = type?.kind === "class" && type.cls !== cls ? new Set(viewFields(type.cls).map((f) => f.name)) : undefined;
  const fields = viewFields(cls).map((f) => {
    const now = (value as Json)[f.name];
    return [f.name, theirs(mapper)(f, cls) && !noForms(f, cls, false) && (declared?.has(f.name) ?? true) ? keptBy(mapper, now, f.type, depth + 1) : `=${textOf(now)}`] as const;
  });
  return join(declared ? [["", cls.name], ...fields] : fields);
}

/** A value as one text, an object of the application too. */
function textOf(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify(value.map(textOf));
  const cls = classOf(value);
  if (cls) return JSON.stringify(viewFields(cls).map((f) => [f.name, textOf((value as Json)[f.name])]));
  return isPlainMap(value) ? JSON.stringify(Object.entries(value).map(([k, v]) => [k, textOf(v)])) : canonical(value);
}

/** Which stored row each posted one is, in a list with something the caller may not read or change, or with rows of
 *  another class than it declares; undefined for a new one. In this order, the same in the four backends: by an id the caller has; the ones they left as they were;
 *  the number they were drawn with, when none is missing and it contradicts nothing; the only one left at its place,
 *  or any when they all keep the same. Whatever is still unclear is refused: a wrong guess gives one row what
 *  another one hides. The state of a page is not refused: its own code may have put others there, so that only an
 *  id or all they see of a row tells it (`asInThePage`), and the others are new ones. */
export function rowsOver(mapper: Mapper, posted: Json[], stored: object[], rowType: Function, name: string): (object | undefined)[] {
  const over: (object | undefined)[] = posted.map(() => undefined);
  try {
    if (stored.length) tellRows(mapper, posted, stored, rowType, over);
  } catch (unclear) {
    if (!(unclear instanceof Unclear)) throw unclear;
    // rows of one class that keep nothing from the caller are never refused: one that nothing tells is a new one
    if (keepsFromThem(mapper, listOf(rowType), stored) || ofSeveralClasses(listOf(rowType), stored)) {
      if (!currentRequest().bindsPage) throw new UserFacingException(rowsUnclear(name));
      unclearInAPage(rowType);
    } else if (!keeps(mapper, listOf(rowType), stored)) return over;
    over.fill(undefined);
    tellRows(mapper, posted, stored, rowType, over, true);
  }
  return over;
}

class Unclear extends Error {}

const listOf = (cls: Function): FieldType => ({ kind: "list", of: { kind: "class", cls: cls as never } });

/** Whether a list, or one of the lists in it, has a row of another class than it declares, or of several. */
function ofSeveralClasses(type: FieldType | undefined, held: unknown): boolean {
  const classes = new Set<Function>();
  let of = type;
  for (let at = type; at?.kind === "list"; at = at.of) of = at.of;
  if (of?.kind === "class") classes.add(of.cls);
  const walk = (one: unknown): void => {
    if (Array.isArray(one)) one.forEach(walk);
    else if (classOf(one)) classes.add(classOf(one)!);
  };
  walk(held);
  return classes.size > 1;
}

function tellRows(mapper: Mapper, posted: Json[], stored: object[], rowType: Function, over: (object | undefined)[], unchanged = false): void {
  const free = new Set(stored.map((_, i) => i));
  const take = (row: number, one: number): void => {
    over[row] = stored[one];
    free.delete(one);
  };
  const unclear = (): never => {
    throw new Unclear();
  };
  const mine = theirs(mapper);
  const declared = { kind: "class", cls: rowType } as FieldType;
  const classes = [...new Set([rowType, ...stored.map((row) => row.constructor)])];
  if (classes.every((cls) => viewFields(cls).some((f) => f.name === "id" && mine(f, cls)))) {
    for (const [row, raw] of posted.entries()) {
      const wanted = canonical(raw["id"]);
      const is = (one: Json): boolean => {
        const id = idOf(one.constructor);
        return id ? idText(id, one["id"], raw["id"]) === idText(id, one["id"], one["id"]) : canonical(one["id"]) === wanted;
      };
      const one = wanted ? [...free].find((i) => is(stored[i] as Json)) : undefined;
      if (one !== undefined) take(row, one);
    }
    return;
  }

  if (currentRequest().bindsPage) {
    asInThePage(mapper, posted, stored, declared, take, free);
    if (free.size && posted.some((raw, row) => !over[row] && !isAdded(raw))) unclearInAPage(rowType);
    return;
  }

  const numbers: (number | undefined)[] = posted.map(() => undefined);
  let broken = false;
  const added = posted.map(() => false);
  for (const [row, raw] of posted.entries()) {
    const said = raw["_rowNumber"];
    if (said === undefined || said === null || said === "") continue;
    const number = typeof said === "number" ? said : typeof said === "string" && said.trim() ? Number(said) : NaN;
    if (!Number.isFinite(number)) added[row] = true;
    else if (number < 0 || !Number.isInteger(number)) broken = true;
    else numbers[row] = number;
  }
  const said = numbers.filter((n): n is number => n !== undefined);
  const within = said.filter((n) => n < stored.length);
  if (broken || new Set(within).size !== within.length) {
    if (!unchanged) unclear();
    broken = true;
    numbers.fill(undefined);
  }
  let counts = within.length === said.length && said.length === stored.length;

  const seen = stored.map((one) => new Map(Object.entries(mapper.rowMap(one.constructor, one)).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, canonical(v)])));
  // a locked value the request makes up is not the caller's to say: it does not make the row another one
  const asked = seen.map((texts, i) => {
    const cls = stored[i]!.constructor;
    const said = new Set(viewFields(cls).filter((f) => own(mapper)(f, cls)).map((f) => f.name));
    return new Map([...texts].filter(([k]) => said.has(k)));
  });
  const twins = new Map<string, number[]>();
  for (const [row, raw] of posted.entries()) {
    if (added[row]) continue;
    const known = new Map(Object.entries(raw).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, canonical(v)]));
    let same = alike(known, seen);
    if (!same.length)
      same = alike(known, asked).filter(
        // one it has of another stored row says it is that one, changed
        (i) => ![...seen[i]!].some(([k, v]) => !asked[i]!.has(k) && known.has(k) && raw[k] !== null && known.get(k) !== v && seen.some((other) => other.get(k) === known.get(k))),
      );
    // they look the same, and nothing says that they are not where they were
    if (same.length > 1 && !said.length && !broken && posted.length === stored.length && same.includes(row) && free.has(row)) same = [row];
    if (same.length > 1) twins.set(same.join(), [...(twins.get(same.join()) ?? []), row]);
    if (same.length !== 1 || !free.has(same[0]!)) continue;
    take(row, same[0]!);
    counts &&= numbers[row] === same[0];
  }
  // the ones that look the same are all there still, and nothing says that they are others
  for (const [ones, rows] of twins) {
    const each = ones.split(",").map(Number);
    const at = rows.map((row) => numbers[row]);
    if (broken || rows.length !== each.length || !each.every((i) => free.has(i))) continue;
    if (at.every((n) => n === undefined)) rows.forEach((row, i) => take(row, each[i]!));
    else if (each.every((i) => at.includes(i))) rows.forEach((row, i) => take(row, at[i]!));
  }
  const left = posted.map((_, row) => row).filter((row) => !over[row] && !added[row]);
  if (unchanged) {
    if (saves()) tellByWhatIsFixed(posted, stored, seen, left, free, numbers, take);
    return;
  }
  if (!left.length || !free.size) return;
  if (counts) {
    for (const row of left) {
      const number = numbers[row];
      if (number === undefined) continue;
      if (!free.has(number)) unclear();
      take(row, number);
    }
    return;
  }
  if (left.length === 1 && free.size === 1 && free.has(left[0]!) && added.filter((a) => !a).length === stored.length) {
    take(left[0]!, left[0]!);
    return;
  }
  const kept = new Set([...free].map((i) => keptBy(mapper, stored[i], declared)));
  // one that is not at its place may be new, and what another one hides is not for it: only its defaults are
  if (kept.size > 1 || ([...free].some((i) => !left.includes(i)) && !kept.has(keptBy(mapper, made(rowType), declared)))) unclear();
  for (const row of left.filter((r) => free.has(r))) take(row, row);
  for (const row of left) if (!over[row] && free.size) take(row, Math.min(...free));
}

/** Whether a posted row says that it is one the user added: its number is not one. */
const isAdded = (raw: Json): boolean => canonical(raw["_rowNumber"]) !== "" && !Number.isFinite(Number(raw["_rowNumber"]));

/** The rows of a page that say all the caller sees of only one of those it has, or of several that keep the same from
 *  them. Never by a number or a place: another one may be there by now. */
function asInThePage(mapper: Mapper, posted: Json[], stored: object[], declared: FieldType, take: (row: number, one: number) => void, free: Set<number>): void {
  const seen = stored.map((one) => Object.entries(mapper.rowMap(one.constructor, one)).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, canonical(v)] as const));
  for (const [row, raw] of posted.entries()) {
    const same = [...stored.keys()].filter((i) => seen[i]!.some(([k]) => k in raw) && seen[i]!.every(([k, v]) => canonical(raw[k]) === v));
    const one = same.find((i) => free.has(i));
    if (one !== undefined && new Set(same.map((i) => keptBy(mapper, stored[i], declared))).size === 1) take(row, one);
  }
}

/** The rows still untold in a list that keeps nothing from this caller, only what no form writes: by those values, which
 *  came with them; then by the number they were drawn with, or by their place, when there are as many (a list that is
 *  numbered again after one is taken out says another row's). The rest are new ones. */
function tellByWhatIsFixed(
  posted: Json[], stored: object[], seen: Map<string, string>[], left: number[], free: Set<number>, numbers: (number | undefined)[], take: (row: number, one: number) => void,
): void {
  const rest = left.filter((row) => {
    const one = [...free].sort((a, b) => Number(a !== numbers[row]) - Number(b !== numbers[row]) || a - b).find((i) => {
      const cls = stored[i]!.constructor;
      const kept = viewFields(cls).filter((f) => noForms(f, cls, false) && f.name in posted[row]! && seen[i]!.has(f.name));
      return kept.length > 0 && kept.every((f) => canonical(posted[row]![f.name]) === seen[i]!.get(f.name));
    });
    if (one !== undefined) take(row, one);
    return one === undefined;
  });
  if (posted.length < stored.length) return;
  const untold = rest.filter((row) => {
    const number = numbers[row];
    if (number === undefined || !free.has(number)) return true;
    take(row, number);
    return false;
  });
  if (posted.length === stored.length) for (const row of untold) if (free.has(row)) take(row, row);
}

/** Refuses another object in the place of one with something this caller may not write: it would be half of each. */
export function refuseHalf(mapper: Mapper, f: FieldInfo, held: object | null | undefined, name: string): void {
  if (held && saves() && keepsFromThem(mapper, f.type, held))
    throw new UserFacingException(`${name} can't be changed here, because it has data that you can't see.`);
}

/** Whether something says that the object of a field is a record of its own, that others may have too. */
const isARecord = (f: FieldInfo, id: FieldInfo): boolean => f.has("lookup") || id.has("generatedValue");

const idOf = (cls: Function): FieldInfo | undefined => viewFields(cls).find((one) => one.name === "id" || one.name === "Id");

/** An id as one text, once it is of its field's type: `" 1"` is 1 for a number. */
function idText(id: FieldInfo, held: unknown, value: unknown): string {
  const text = canonical(value);
  const isNumber = id.type.kind === "integer" || id.type.kind === "number" || typeof held === "number";
  return isNumber && text.trim() !== "" && Number.isFinite(Number(text)) ? String(Number(text)) : text;
}

/** Whether the record that is being edited has an object there: one that says which it is, or anything of its own. */
function isThere(mapper: Mapper, held: object | null | undefined, id: FieldInfo): boolean {
  if (!held || currentRequest().saves !== "edit") return false;
  const cls = held.constructor;
  const fresh = made(cls) as Json | null;
  const text = (of: object | null, f: FieldInfo): string => canonical((of as Json | null)?.[f.name]);
  return viewFields(cls).some((f) => (f === id || theirs(mapper)(f, cls)) && text(held, f) !== "" && (f === id || text(held, f) !== text(fresh, f)));
}

/** Refuses what came in the place of an object that is no record of its own when it leaves out something that one has and
 *  the caller can see and edit: to save it would empty it, and nobody asked for that. A record may say only its id. */
export function refusePart(mapper: Mapper, f: FieldInfo, held: object | null | undefined, incoming: Json, name: string): void {
  if (!held) return;
  const cls = held.constructor;
  const id = idOf(cls);
  const has = (one: FieldInfo): boolean => canonical((held as Json)[one.name]) !== "";
  if (!id || isARecord(f, id) || !isThere(mapper, held, id)) return;
  const sent = (one: FieldInfo): boolean => Object.keys(incoming).some((key) => key === one.name || key.startsWith(`${one.name}-`));
  if (viewFields(cls).some((one) => one !== id && own(mapper)(one, cls) && has(one) && !sent(one)))
    throw new UserFacingException(`${name} can't be changed with only part of its fields: send the whole object.`);
}

/**
 * What a request says of the ONE object a field holds, and which one that is: "same", the one there is; "another", chosen
 * by its id, which is another object and comes whole, with nothing of the one before; "none", taken away. The fields of its
 * form travel beside the object (`customer-name`): where they still say what there was, the object that came in its place
 * is what was changed. "only its id": the form of the one there was says another id, and all the rest it shows is still of
 * the one before.
 */
export function saidOf(mapper: Mapper, f: FieldInfo, held: object | null | undefined, state: Json, incoming: Json | undefined): [Json | undefined, "same" | "another" | "none" | "only its id" | "half"] {
  const cls = (f.type as { cls: Function }).cls;
  const prefix = `${f.name}-`;
  const beside = Object.entries(state).filter(([k]) => k.startsWith(prefix) && k.length > prefix.length).map(([k, v]): [string, unknown] => [k.slice(prefix.length), v]);
  const like = held ?? made(cls);
  const shown = (like ? mapper.formInitialData(like.constructor, like) : {}) as Json;
  // what its form was drawn with for one of its fields, or of the objects inside it (`address-city`)
  const inside = (key: string): unknown => key.split("-").reduce<unknown>((at, k) => (at && typeof at === "object" ? (at as Json)[k] : undefined), shown) ?? shown[key];
  const old = ([k, v]: [string, unknown]): boolean => ["", canonical(inside(k))].includes(canonical(v));
  const taken = f.name in state && (state[f.name] === null || state[f.name] === "");
  const blank = (id: string): boolean => id === "" || id === "0";
  const id = idOf(held ? held.constructor : cls);
  const own = id && (held as Json | null | undefined)?.[id.name];
  const text = (value: unknown): string => (id ? idText(id, own, value) : "");
  const now = text(own);
  const typed = text(id && Object.fromEntries(beside)[id.name]);
  // the one there is, with the id it has: neither another way of writing it nor a blank takes it away. Where nothing says it
  // is a record of its own, and nothing of it is kept from the caller, its id can be cleared as any other field
  const same = (one: Json | undefined): [Json | undefined, "same"] => {
    if (!one || !id || currentRequest().saves === "new" || blank(now) || !(id.name in one)) return [one, "same"];
    const said = text(one[id.name]);
    const stays = !blank(said) ? said === now
      : keepsFromThem(mapper, f.type, held)
        || (saves() && (isARecord(f, id) || !blank(typed) || !beside.some(([k]) => k === id.name)));
    if (!stays) return [one, "same"];
    const { [id.name]: _, ...rest } = one;
    return [rest, "same"];
  };
  if (taken && beside.every(old)) return saves() && held ? [undefined, "none"] : same(incoming);
  const nested = state[f.name] as Json | undefined;
  // in a save, what there is says what the form was drawn with: of the two ways, the one that was changed counts
  if (((nested && typeof nested === "object") || taken) && saves())
    incoming = { ...nested, ...Object.fromEntries(beside.filter(([k, v]) => canonical(v) !== canonical(inside(k)))) };
  if (!incoming || !id) return [incoming, "same"];
  let wanted = text(incoming[id.name]);
  const other = nested && typeof nested === "object" ? text(nested[id.name]) : "";
  // an object that does not say which it is, is the one there was
  const had = blank(other) ? now : other;
  if (saves() && !blank(typed) && typed !== now && typed !== had && (!blank(had) || isThere(mapper, held, id))) {
    if (isARecord(f, id)) return [incoming, "only its id"];
    // nothing says it is a record of its own: its id is one more field of the record that has it (a passport's number)
    if (keepsFromThem(mapper, f.type, held)) return [incoming, "half"];
    // taken away, and another in its place: nothing of the one before is part of it
    return [incoming, taken ? "another" : "same"];
  }
  if ((blank(typed) || typed === now) && !blank(other) && other !== now) {
    incoming = { ...nested, ...Object.fromEntries(beside.filter((one) => !old(one))) };
    wanted = other;
  }
  // a page is made anew on each request: what it has before it is bound may have no id yet
  return blank(wanted) || wanted === now || (!saves() && blank(now)) ? same(incoming) : [incoming, "another"];
}

function alike(known: Map<string, string>, rows: Map<string, string>[]): number[] {
  return rows.flatMap((texts, i) => {
    const common = [...known.keys()].filter((k) => texts.has(k));
    return common.length && common.every((k) => known.get(k) === texts.get(k)) ? [i] : [];
  });
}

/** What the rows there keep from the caller, whatever class a new one is of. */
function shutIn(mapper: Mapper, stored: object[], rowType: Function): Set<string> {
  return new Set([rowType, ...stored.map((row) => row.constructor)].flatMap((cls) => viewFields(cls).filter((f) => !theirs(mapper)(f, cls)).map((f) => f.name)));
}

/** Binds what a request says of one object into `target`, which is the caller's to change; `shut`: names it is not
 *  asked about. */
export type Into = (target: object, raw: Json, shut: Set<string>) => void;

const NOTHING: Set<string> = new Set();

/** The rows of a list, each laid over the stored one it is. */
export function laidRows(mapper: Mapper, posted: Json[], held: unknown, type: FieldType, rowType: Function, name: string, into: Into): object[] {
  const stored = Array.isArray(held) ? held.map((row) => (isPlainMap(row) ? Object.assign(made(rowType) ?? {}, row) : (row as object))).filter((row) => typeof row === "object" && row !== null) : [];
  const kept = keeps(mapper, type, stored) || ofOtherClass(type, stored);
  const over = kept ? rowsOver(mapper, posted, stored, rowType, name) : [];
  const fresh = kept ? shutIn(mapper, stored, rowType) : NOTHING;
  return posted.map((raw, i) => {
    const one = over[i];
    const row = one ? copyOf(one) : (made(rowType) ?? {});
    into(row, raw, new Set([...(one ? NOTHING : fresh), ...fixedIn(row.constructor, !one)]));
    return row;
  });
}

/** A copy the page then owns: the object may be shared. */
export const copyOf = <T extends object>(one: T): T => Object.assign(Object.create(Object.getPrototypeOf(one) as object) as T, one);

/** The stored list each one of `raw` still is, when it says the same as only that one. */
function leftAsTheyWere(mapper: Mapper, raw: unknown[], type: FieldType | undefined, stored: unknown[]): unknown[] {
  const bare = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(bare) : isPlainMap(value) ? Object.fromEntries(Object.entries(value).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, bare(v)])) : value;
  const said = stored.map((one) => textOf(bare(readable(mapper, type, one, (v) => v))));
  const asked = raw.map((one) => textOf(bare(one)));
  return asked.map((text) => (said.indexOf(text) >= 0 && said.indexOf(text) === said.lastIndexOf(text) && asked.indexOf(text) === asked.lastIndexOf(text) ? stored[said.indexOf(text)] : undefined));
}

/** `raw` of a type no form of its own binds (a map, a list in a list), over what the server has there. */
export function laid(mapper: Mapper, raw: unknown, type: FieldType | undefined, held: unknown, name: string, into: Into): unknown {
  const of = type?.kind === "list" ? type.of : undefined;
  if (Array.isArray(raw)) {
    let stored: unknown[] = Array.isArray(held) ? held : [];
    const rowType = of?.kind === "class" ? of.cls : classOf(stored[0]);
    if (rowType && raw.length && raw.every(isPlainMap) && !stored.some((s) => Array.isArray(s) || isPlainMap(s))) return laidRows(mapper, raw, stored, { kind: "list", of: { kind: "class", cls: rowType as never } }, rowType, name, into);
    // a list in a list has nothing to be told by but its place
    if (stored.length && raw.length !== stored.length && raw.some((r) => typeof r === "object" && r !== null) && (keeps(mapper, type, held) || ofSeveralClasses(type, held))) {
      if (keepsFromThem(mapper, type, held) || ofSeveralClasses(type, held)) {
        if (!currentRequest().bindsPage) throw new UserFacingException(rowsUnclear(name));
        unclearInAPage(classOf(stored.flat(32)[0]));
      }
      stored = leftAsTheyWere(mapper, raw, of, stored);
    }
    return raw.map((r, i) => laid(mapper, r, of, stored[i], name, into));
  }
  if (!isPlainMap(raw)) return type ? fromWire(type, raw, held) : raw;
  const cls = classOf(held) ?? (type?.kind === "class" ? type.cls : undefined);
  if (cls) {
    const target = classOf(held) ? copyOf(held as object) : made(cls);
    if (!target) return raw;
    into(target, raw, fixedIn(target.constructor, !classOf(held)));
    return target;
  }
  const before = isPlainMap(held) ? held : {};
  // a new key of a map of objects is one of them: with what they keep by default
  const known = Object.values(before).map(classOf).find((c) => c !== undefined);
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, laid(mapper, v, known ? { kind: "class", cls: known as never } : undefined, Object.hasOwn(before, k) ? before[k] : undefined, name, into)]));
}
