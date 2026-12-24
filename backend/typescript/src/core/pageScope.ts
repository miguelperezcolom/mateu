// THE place where the state a request brings is bound to a page object, and what a page says a list it
// embeds is about.
//
// `scopeSeals` binds a list to the page that drew it. The page itself is drawn from a request too: its
// address (`/bookings/7`) and the state the browser holds, which used to win over the address — so a
// request for `/bookings/7` naming another booking in its state drew the page, and sealed its lists, for
// that other booking, while whoever checked the address had seen 7. For the fields of a page that say
// what a list it embeds is about (`feeding`), and only for those, a value is taken from the first of:
//
// - the page's own seal (`_pageSeal`, in the state the server answered): what the server itself set, for
//   this caller; over the address only when the page was drawn at this address;
// - the address: the path parameters of the route;
// - a field the user can edit: the request — it is what the user typed;
// - a field the user cannot edit (`@readOnly`, `@hidden`): what the page itself says, else the
//   query string. When neither says anything and the request claims a value, the request is refused: a
//   list with no parent may list all.
//
// No kind of page can forget it, for it is not theirs to remember:
//
// - the rule is applied by the binder itself (`bind`, behind `SyncHandler.bindState`), whoever calls it: a
//   plain view, a wizard, a master-detail, an editable view, a crud's record, a list's own fields
//   (`bindList`);
// - a list is sealed only for a page object that came through here (`vouched`): bound by `bind`, loaded by
//   the application's store (`fromServer`), or built by the page (`built`). A page made any other way draws
//   its lists without a seal, and they answer 403;
// - and only while the page AGREES (`Bound`): the page's own code may make a list about any of its fields,
//   whatever its name, so nothing the user cannot edit and nothing the address names may hold a value of
//   the request that neither the address, nor the page's seal, nor the page itself says.
import type { Json } from "../dtos/build.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import { byCode, locks, unseen } from "./editableNow.js";
import type { Mapper } from "./mapper/mapper.js";
import { nestedStateOf } from "./nestedState.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, withRequest, type RunActionRq } from "./request.js";
import { CollectionDetail, Dashboard, Welcome } from "../uidl/archetypes.js";
import { CalendarPage, DataManagement, Foldout, GanttPage, GeneralOverview, ItemOverview, TodoList } from "../uidl/archetypePages.js";
import { isEditableView } from "../uidl/editableViews.js";
import { PAGE_ORIGIN, sealed as sealedScope, sealerOf, simpleOwnFields } from "./scopeSeals.js";
import { fieldClass, isOrchestrator, isSubresource, markerOf } from "./subresources.js";
import type { Uploads } from "./uploads.js";
import { createHash } from "node:crypto";

/** The state key a page's seal travels under. */
export const PAGE_SEAL = "_pageSeal";

/** What the binder knows of the request in flight, and the page objects it vouches for. */
export interface PageBinding {
  mapper: Mapper;
  uploads: Uploads | undefined;
  route: string | null | undefined;
  sent: Json;
  loading: boolean;
  /** A page built with nothing from the request: all it has is its address. */
  byAddress?: boolean;
  /** While the server lays over a page what it said itself. */
  serverSays?: boolean;
  address: Json;
  /** What an address says, for a page of a type that answers on it. */
  addressAt: (route: string | null | undefined, type: string | null | undefined) => Json;
  query: Json;
  /** Page objects bound here, loaded by the store, or built by a page that agrees with its address. */
  known: object[];
  /** The records creation forms start from: not stored yet. */
  blank: object[];
  /** Every record a crud or a listing draws, stored or not. */
  records: object[];
  /** Those of them rebuilt from the request. */
  rebuilt: object[];
  /** The pages bound from this request's state (not records). */
  pages: Bound[];
  /** What the list this request is of was given: by the page it is embedded in, or by its address. */
  given?: Json;
  /** The stored record this request is of (undefined: the store has it no more), and whether nothing of it
   *  can be edited there. */
  record?: { stored: object | undefined; whole: boolean };
}

export function bindingOf(mapper: Mapper, rq: RunActionRq, addressAt: PageBinding["addressAt"]): PageBinding {
  return { mapper, uploads: mapper.uploads, route: rq.route, sent: { ...(rq.componentState ?? {}) }, loading: !rq.actionId || rq.actionId === "__load__", address: addressAt(rq.route, rq.serverSideType), addressAt, query: currentRequest().query ?? {}, known: [], pages: [], blank: [], records: [], rebuilt: [] };
}

const isObject = (v: unknown): v is object => typeof v === "object" && v !== null;

/** `state` — a request's, with whatever its parameters or its rows laid over it — with every field the
 *  request may not decide as the page says it. What the server does on a page's behalf (a proxied call, the
 *  re-check of an action's `enabledWhen`) reads this, never the request. `but`: left as they are. */
export function checked(state: Json, but: string[] = []): Json {
  const binding = currentRequest().binding;
  if (!binding) return state;
  const out = { ...state };
  // a page with no object of its own (a definition) still has an address
  const says: Json = binding.pages.length ? Object.assign({}, ...binding.pages.map((p) => p.checked(binding))) : { ...binding.address };
  for (const [key, value] of Object.entries(binding.given ?? {})) says[key] = value;
  if (binding.record?.stored) {
    const { stored, whole } = binding.record;
    const locked = withOverride({ crudMode: "edit" }, () => locks(binding.mapper, stored.constructor as Function, stored));
    for (const [key, shut] of locked) if (shut || whole) says[key] = at(stored, key);
  }
  for (const [key, value] of Object.entries(says)) if (!but.includes(key)) lay(out, key, value);
  return out;
}

/** `state` without what this request's caller may not see: for a text they are shown. */
export function seen(state: Json): Json {
  const { binding } = currentRequest();
  if (!binding) return state;
  const out = { ...state };
  for (const shown of [...binding.pages.map((p) => p.page), ...(binding.record?.stored ? [binding.record.stored] : [])])
    for (const key of unseen(binding.mapper, shown.constructor as Function)) lay(out, key, undefined);
  return out;
}

/** Every simple field of `page`, and whether the user cannot edit it: as the server's own page says of one
 *  bound from the request, and as it says itself of one the server made. */
const locksOf = (binding: PageBinding, page: object): Map<string, boolean> => binding.pages.find((p) => p.page === page)?.locks ?? locks(binding.mapper, page.constructor as Function, page);

/** This request is of the record `stored`, as the store has it now: what the user cannot edit of it (`whole`:
 *  anything, on a page that edits nothing) is that one's to say. */
export function ofRecord(stored: object | null | undefined, whole = false): void {
  const { binding } = currentRequest();
  if (binding) binding.record = { stored: stored ?? undefined, whole };
}

/** This request is of `record`, which a creation form is making: what the user cannot edit there is what the
 *  server's own new record says. */
export function ofNew(record: object): void {
  const binding = currentRequest().binding;
  if (!binding) return;
  const locked = withOverride({ crudMode: "new" }, () => locks(binding.mapper, record.constructor as Function, record));
  binding.given = { ...binding.given };
  for (const [key, shut] of locked) if (shut) binding.given[key] = at(record, key);
}

/** The record this request is of, when it is of one. */
export const recordOf = (): PageBinding["record"] => currentRequest().binding?.record;

/** `value` as what `state` says of `key`, however the request spelled it (nested, flattened with dashes or
 *  with dots). */
function lay(state: Json, key: string, value: unknown): void {
  for (const other of Object.keys(state)) if (other !== key && other.replaceAll(".", "-") === key) delete state[other];
  const at = key.indexOf("-");
  if (at < 0) {
    state[key] = value;
    return;
  }
  const inner = { ...(nestedStateOf(state, key.slice(0, at)) ?? {}) };
  lay(inner, key.slice(at + 1), value);
  state[key.slice(0, at)] = inner;
}

/** `draw`, called once this request is over (an item its task streams): what it draws is still of this
 *  request, all that is known of it included — its caller, its pages, what they may not read. The one way to
 *  draw a view outside its request. */
export function later<A extends unknown[], R>(draw: (...args: A) => R): (...args: A) => R {
  // but for what only the request's own answer can end: a task it answers runs to its end
  const request = { ...currentRequest(), pendingStreams: undefined, microFrontends: undefined };
  return (...args) => withRequest(request, () => draw(...args));
}

/** `made`, which the application's store loaded: the lists it embeds may be sealed for what it says. Never
 *  for an object filled from the request, nor for one a page built (`built`). */
export function fromServer<T>(made: T): T {
  if (isObject(made)) currentRequest().binding?.known.push(made);
  return made;
}

/** `made`, the record a creation form starts from: the server's own, and not stored yet — a list it
 *  embeds has no parent, so it is empty and its store is never asked (`noParent`). */
export function notStored<T extends object>(made: T): T {
  currentRequest().binding?.blank.push(made);
  return drawnRecord(made);
}

/** `made`, rebuilt from the request, is the record its action runs on: what the action builds is about it. Not
 *  vouched for: that is the binder's to say. */
export function onScreen(made: object, unsaved = false): void {
  const { binding } = currentRequest();
  binding?.records.push(made);
  binding?.rebuilt.push(made);
  if (unsaved) binding?.blank.push(made);
}

/** `made`, a record the framework draws: whoever its lists are of, it says it. */
export function drawnRecord<T>(made: T): T {
  if (isObject(made)) currentRequest().binding?.records.push(made);
  return fromServer(made);
}

/** What a list has no parent for: its record is not stored yet; its page gives it one, and it is empty. */
export type NoParent = "new" | "none";

/** Why the list `island` that `host` embeds has no parent: it is empty then, and its store is never asked.
 *  `host` is the list itself when a page's own code built it. Undefined for a list that has one, for one its
 *  page gives none (a list of its own), and for one whose parent the user can still choose. */
export function noParent(host: object, island: Function, scope: Json): NoParent | undefined {
  const { binding } = currentRequest();
  if (!binding) return undefined;
  if (ofNoStoredRecord(host, scope)) return "new";
  const builtByCode = host instanceof (island as new () => object);
  // what is on screen: the page of this request, else the record it is of
  const page = builtByCode ? (binding.pages.at(-1)?.page ?? binding.records.at(-1)) : host;
  if (!page) return undefined;
  const cls = page.constructor as Function;
  const names = simpleOwnFields(island);
  const fields = viewFields(cls);
  const sub = fields.find((f) => fieldClass(f) === island && isSubresource(f));
  const inside = (records: object[]): boolean => records.some((made) => holds(made, page, new Set()));
  const [ofRecord, unstored] = [inside(binding.records), inside(binding.blank)];
  const locked = locksOf(binding, page);
  // the list's field -> where it comes from, whether a `context` names it
  const given = new Map(fields.filter((f) => names.has(f.name) && !fieldClass(f)).map((f) => [f.name, { from: f, explicit: false }]));
  for (const pair of (sub && markerOf(sub)?.context) ?? []) {
    const [target, source] = pair.split("=").map((x) => x.trim());
    const from = fields.find((f) => f.name === (source || target));
    if (from) given.set(target!, { from, explicit: true });
  }
  // a `context` names the parents: what else the page says under a name of the list's is a filter, not one
  const declared = [...given.values()].some((g) => g.explicit);
  if (declared) for (const [target, g] of given) if (!g.explicit) given.delete(target);
  // a number nobody set is 0: a real one when the address or the store gave it
  const empty = (target: string): boolean => {
    const value = scope[target];
    return !says(value) && !(value === 0 && ((given.get(target)?.from.name ?? target) in binding.address || (ofRecord && !unstored)));
  };
  if (builtByCode || !sub) {
    // a list the page's code builds has no `context` to say which field its parent goes in
    const onScreen = fixedOnScreen(binding, page, ofRecord);
    if ([...names].some((n) => onScreen.has(canonical(scope[n])))) return undefined; // it was handed what is on screen
    // ...and what the page says under the same name, and the list does not, was not handed over
    for (const target of [...given.keys()]) if (empty(target) && !NO_VALUE.has(canonical((page as Json)[target]))) given.delete(target);
  }
  const counting = [...given].filter(([, g]) => ofRecord || g.from.name in binding.address || locked.get(g.from.name) === true);
  // a record not stored yet has nothing to give what a `context` names, even when another field says something
  if (unstored && counting.some(([target, g]) => g.explicit && empty(target))) return "new";
  const all = [...given.keys(), ...(declared ? [] : Object.keys(binding.address).filter((n) => names.has(n)))];
  return counting.length && all.every(empty) ? "none" : undefined;
}

/** What names nobody, as text. */
const NO_VALUE = new Set(["", "0", "false"]);

/** What is on screen and the user cannot have typed, as text: what the address says, what the page says of the
 *  fields they cannot edit, the record as the store has it. */
function fixedOnScreen(binding: PageBinding, page: object, ofRecord: boolean): Set<string> {
  const asStored = ofRecord && (!!binding.record || !binding.rebuilt.includes(page));
  const from = asStored && binding.record ? binding.record.stored : page;
  const values = from ? [...locksOf(binding, from)].flatMap(([key, locked]) => (asStored || locked ? [at(from, key)] : [])) : [];
  return new Set([...Object.values(binding.address), ...values].map(canonical).filter((text) => !NO_VALUE.has(text)));
}

/** Whether the list `host` embeds is about a record that is not stored yet: a creation form's, when nothing
 *  says whose list it is, or only the id the form was just given does. */
function ofNoStoredRecord(host: object, scope: Json): boolean {
  const record = currentRequest().binding?.blank.find((made) => holds(made, host, new Set()));
  if (!record) return false;
  const given = viewFields(record.constructor).filter((f) => f.name === "id" || f.has("generatedValue")).map((f) => (record as Json)[f.name]).filter(says).map(String);
  const said = Object.values(scope).filter(says).map(String);
  return !said.length || said.some((v) => given.includes(v));
}

/** `view`, which a page built in its own code (an EmbeddedView, what an action returned): vouched for as its
 *  page is. A component is no page: what it embeds is checked where it is drawn. */
export function built<T>(view: T): T {
  return isObject(view) && !("wireType" in view) ? fromServer(view) : view;
}

/** Whether what `host` says may be sealed: it, or the page object that holds it, came through here, and the
 *  pages of this request agree. Outside a request there is nobody to distrust. */
export function vouched(host: object): boolean {
  const binding = currentRequest().binding;
  return !binding || (binding.known.some((root) => holds(root, host, new Set())) && binding.pages.every((p) => !p.disagrees(binding)));
}

function holds(root: unknown, wanted: object, seen: Set<object>): boolean {
  if (root === wanted) return true;
  if (!isObject(root) || Array.isArray(root) || seen.has(root)) return false;
  seen.add(root);
  return Object.values(root).some((v) => isObject(v) && holds(v, wanted, seen));
}

/** How the binder writes an object's values, and runs its hook. */
export interface Writer {
  /** `put`: the fields whose value in `state` the server put there, none of them the request's. */
  values(instance: object, state: Json, put?: Set<string>): void;
  hook(instance: object): void;
}

/** Binds the request's `state` to `instance`: the ONE way in. `record`: a crud's record, a row, a form's
 *  object — not the page at the address, whose parameters are not its own; what the user cannot edit keeps
 *  what the object holds. `fixed`: what the seal of the page it is embedded in says. */
export function bind(writer: Writer, instance: object, state: Json | null | undefined, how: { record?: boolean; fixed?: Json } = {}): void {
  const binding = currentRequest().binding;
  if (!binding) {
    writer.values(instance, state ?? {});
    writer.hook(instance);
    return;
  }
  /** The page as its own code leaves it when neither the request nor its query string says anything (and as
   *  far as its code gets: one opened by a link may not load without it). `made`: run what fills a page
   *  after its hook on this one. */
  const silent = (made?: object): object | undefined => {
    try {
      if (made) {
        const { component } = made as { component?: () => unknown };
        if (typeof component === "function") component.call(made);
        return made;
      }
      made = new (instance.constructor as new () => object)();
      const quiet = made;
      withOverride({ binding: { ...binding, sent: {}, query: {}, loading: true, byAddress: true, known: [], pages: [], blank: [], records: [], rebuilt: [], record: undefined } }, () => bind(writer, quiet, { ...(how.fixed ?? {}) }, { fixed: how.fixed ?? {} }));
    } catch {
      // what it says until then is what it says
    }
    return made;
  };
  /** The page as the server builds it when it says `says` itself; undefined when it cannot. */
  const server = (says: Json): object | undefined => {
    try {
      const made = new (instance.constructor as new () => object)();
      const own: Json = {};
      for (const [key, value] of Object.entries(says)) lay(own, key, value);
      withOverride({ binding: { ...binding, sent: {}, query: {}, loading: true, byAddress: true, serverSays: true, known: [], pages: [], blank: [], records: [], rebuilt: [], record: undefined } }, () => {
        writer.values(made, own);
        writer.hook(made);
      });
      return made;
    } catch (e) {
      console.warn(`[mateu] ${typeName(instance.constructor)} could not be built to ask what can be edited of it:`, e); // whoever cannot say does not unlock
      return undefined;
    }
  };
  const page = new Page(binding, instance.constructor, state, how.record === true, how.fixed ?? {}, silent, server);
  const before = new Map(page.guarded.map((key) => [key, at(instance, key)]));
  writer.values(instance, page.state, page.written(instance));
  // as bound: what the page's code does with it from here on is its own
  if (!how.record) binding.pages.push(new Bound(instance, page, before, writer));
  binding.known.push(instance);
  writer.hook(instance);
  if (!how.record) page.check(instance);
}

/** The refusal when nobody can say what the page says. */
const RELOAD = "This page is out of date. Reload it and try again.";

/** A page bound from the request, and what of it only the request says. */
export class Bound {
  readonly sealed: Json;
  /** What the request changed of what the user cannot edit or the address names — emptying it, or
   *  switching it off, counts — unless it says just what the server or the address does. */
  private readonly loose: { key: string; held: string; addressed: boolean }[];
  private readonly fixed: Json;
  private doubt: boolean | undefined;

  constructor(readonly page: object, private readonly rule: Page, before: Map<string, unknown>, private readonly writer: Writer) {
    this.sealed = rule.sealed;
    this.fixed = rule.fixed;
    this.loose = rule.guarded
      .map((key) => ({ key, value: at(page, key), held: canonical(at(page, key)), addressed: key in rule.address }))
      // an empty text where there was nothing is a change too; what the address names is always checked
      .filter(({ key, value, held, addressed }) => (held !== canonical(before.get(key)) || (value ?? null) === null !== ((before.get(key) ?? null) === null) || (addressed && key in rule.state)) && !rule.confirmed(key, held));
  }

  /** What the page says of each field a request may not decide, as the wire says it: what the request does
   *  when it says just what the server or the address did, else the address, the page's seal, or the page
   *  itself. */
  checked(binding: PageBinding): Json {
    if (this.rule.unsigned) throw new UserFacingException(RELOAD);
    const loose = new Set(this.loose.map((l) => l.key));
    let fresh: object | undefined;
    const says = (key: string): unknown => {
      const sent = stateAt(this.rule.state, key) ?? undefined;
      const raw = sent === "" && !(key in this.sealed) ? undefined : sent; // emptied says nothing, unless the page was signed so
      const held = at(this.page, key);
      if (!loose.has(key) && raw !== undefined && (canonical(raw) === canonical(held) || this.rule.confirmed(key, canonical(held)))) return raw;
      // ...and what the page's code made of a request that says what the page does not is not the page's
      if (key in this.rule.address) return this.rule.address[key];
      if (key in this.sealed) return String(this.sealed[key]).startsWith(DIGEST) ? undefined : this.sealed[key];
      if (!loose.size) return held;
      fresh ??= this.fresh(binding);
      if (!fresh) throw new UserFacingException(RELOAD);
      return at(fresh, key);
    };
    return Object.fromEntries(this.rule.guarded.map((key) => [key, says(key)]));
  }

  get locks(): Map<string, boolean> {
    return this.rule.locks;
  }

  get unsigned(): boolean {
    return this.rule.unsigned;
  }

  /** Whether some field of it holds what only the request says. */
  disagrees(binding: PageBinding): boolean {
    return (this.doubt ??= this.find(binding));
  }

  private find(binding: PageBinding): boolean {
    if (!this.loose.length) return false;
    if (this.loose.some((l) => l.addressed)) return true; // the address says another
    const fresh = this.fresh(binding);
    return !fresh || this.loose.some(({ key, held }) => held !== canonical(at(fresh, key)));
  }

  /** The page as it is at this address when the request says nothing. */
  private fresh(binding: PageBinding): object | undefined {
    try {
      const page = new (this.page.constructor as new () => object)();
      withOverride({ binding: { ...binding, sent: {}, loading: true, byAddress: true, known: [], pages: [], blank: [], records: [], rebuilt: [], record: undefined } }, () => bind(this.writer, page, { ...this.fixed }, { fixed: this.fixed }));
      return page;
    } catch {
      return undefined; // a page that cannot say vouches for nothing
    }
  }
}

/** `value` as one text whichever side wrote it: typed by the page, or read from the wire. */
export function canonical(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return JSON.stringify(value.map(canonical));
  if (typeof value !== "object") return String(value);
  const said = Object.entries(value).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, canonical(v)] as const);
  return JSON.stringify(Object.fromEntries(said.filter(([, v]) => v !== "").sort(([a], [b]) => (a < b ? -1 : 1))));
}

/** How a value too long for a seal is said in it. */
const DIGEST = "#sha256:";

/** A value as a seal says it: one too long, by its digest. */
function sealedForm(value: unknown): unknown {
  if (typeof value === "string" ? value.length <= 100 : !isObject(value)) return value;
  return `${DIGEST}${createHash("sha256").update(canonical(value)).digest("hex")}`;
}

/** The value of the field a dash path names (`section-parentId`). */
function at(page: object | undefined, key: string): unknown {
  return key.split("-").reduce<unknown>((value, step) => (value as Json | null | undefined)?.[step], page);
}

/** What a state says of `key`, nested or flattened — read as the binder reads it. */
function stateAt(state: Json, key: string): unknown {
  const path = key.split("-");
  const name = path.pop()!;
  return path.reduce<Json | undefined>((level, step) => level && nestedStateOf(level, step), state)?.[name];
}

/** A crud's or a listing's OWN fields: what the page it is embedded in sealed (`fixed`), else what the
 *  address names, else (a field that is no page's context) the state its page sent. */
export function bindList(cls: Function, list: object, state: Json | null | undefined, fixed: Json | undefined): void {
  const { binding } = currentRequest();
  const address = binding?.address ?? {};
  const own = list as Json;
  const names = new Set(viewFields(cls).map((f) => f.name));
  if (binding) binding.given = { ...Object.fromEntries(Object.entries(address).filter(([name]) => names.has(name))), ...sealedScope(fixed) };
  for (const { name } of viewFields(cls)) {
    if (fixed && name in fixed) continue;
    const value = name in address ? address[name] : state?.[name];
    if (value !== undefined && value !== null && (own[name] === null || own[name] === undefined)) own[name] = value;
  }
}

/** The framework's pages whose content their own methods build. Asked when a page is drawn and not read while this
 *  module loads: those classes import it too, and with the package's index first they aren't there yet. */
const treeBuilders = (): Function[] => [Dashboard, Welcome, CollectionDetail, Foldout, ItemOverview, GeneralOverview, TodoList, CalendarPage, GanttPage, DataManagement];

/** Whether a page's code builds what it shows: the list it embeds may be about any of its fields. */
export function buildsItsTree(cls: Function): boolean {
  return typeof (cls.prototype as { component?: unknown } | undefined)?.component === "function" || treeBuilders().some((b) => cls === b || cls.prototype instanceof b);
}

const embedding = new WeakMap<Function, boolean>();

/** Whether a page draws a list: one it (or a section of it) declares or holds, or any its code builds. */
export function embeds(cls: Function): boolean {
  let known = embedding.get(cls);
  if (known === undefined) embedding.set(cls, (known = buildsItsTree(cls) || isEditableView(cls) || declaresList(cls, [])));
  return known;
}

function declaresList(cls: Function, within: Function[]): boolean {
  return viewFields(cls).some((f) => {
    const nested = fieldClass(f);
    return !!nested && (isSubresource(f) || isOrchestrator(nested) || (nested !== cls && !within.includes(nested) && declaresList(nested, [...within, cls])));
  });
}

const cache = new WeakMap<Function, string[]>();

/** `cls`'s fields that say what a list it embeds is about. Empty for a page that embeds none. */
export function feeding(cls: Function): string[] {
  const known = cache.get(cls);
  if (known) return known;
  const fields = viewFields(cls);
  const named = new Set<string>();
  for (const f of fields) {
    const list = fieldClass(f);
    if (!list || !(isSubresource(f) || isOrchestrator(list))) continue;
    for (const n of simpleOwnFields(list)) named.add(n);
    for (const binding of markerOf(f)?.context ?? []) {
      const [target, source] = binding.split("=", 2) as [string, string | undefined];
      named.add((source || target).trim());
    }
  }
  // what an editable view is about are its own fields
  if (isEditableView(cls)) for (const n of simpleOwnFields(cls)) named.add(n);
  const out = fields.filter((f) => named.has(f.name) && !fieldClass(f)).map((f) => f.name);
  cache.set(cls, out);
  return out;
}

/** `cls` and the sections it nests that embed a list, each with where it is and its state. */
function levels(cls: Function, state: Json, path: string[] = [], within: Function[] = []): { cls: Function; path: string[]; state: Json }[] {
  const out = feeding(cls).length ? [{ cls, path, state }] : [];
  for (const f of viewFields(cls)) {
    const nested = fieldClass(f);
    if (nested && nested !== cls && !within.includes(nested) && !isOrchestrator(nested) && !isSubresource(f)) {
      out.push(...levels(nested, nestedStateOf(state, f.name) ?? {}, [...path, f.name], [...within, cls]));
    }
  }
  return out;
}

/** Of a page just made, whose fields have what the class declares: a parent is often declared as an empty text or a
 *  zero. A stored record is not asked this: what it has is what it has. */
export const declaresNothing = (v: unknown): boolean => v === null || v === undefined || v === "" || v === 0;
const says = (v: unknown): boolean => v !== null && v !== undefined && v !== "" && v !== 0;
const pathOf = (route: string | null | undefined): string => normalizeRoute((route ?? "").split("?")[0]);

/** How many times a page is asked what can be edited of it before what still changes counts as locked. */
const ROUNDS = 5;

/** One request's page: the state it may be bound from, and what is still to check once it is. */
export class Page {
  state: Json;
  private readonly claims: string[][] = [];

  /** The values the page's own seal says. */
  readonly sealed: Json = {};
  /** The fields a request may not decide: those the user cannot edit, and those the address names. */
  readonly guarded: string[] = [];
  readonly address: Json;
  private readonly query: Json;
  private here = false;
  /** Every simple field, and whether the user cannot edit it. */
  readonly locks: Map<string, boolean>;
  /** Its code decides what can be edited, the request says something, and no signature says of what page. */
  unsigned = false;
  private saidAlone: { page: object | undefined; later?: boolean } | undefined;

  constructor(private readonly binding: PageBinding, private readonly cls: Function, state: Json | null | undefined, record: boolean, readonly fixed: Json, private readonly silent: (made?: object) => object | undefined, private readonly server: (says: Json) => object | undefined) {
    this.state = { ...(state ?? {}) };
    const address = (this.address = record ? {} : binding.address);
    this.query = record ? {} : binding.query;
    this.locks = locks(binding.mapper, cls);
    const code = byCode(cls);
    const all = levels(cls, this.state);
    if (record) {
      if (code) for (const key of this.locks.keys()) this.locks.set(key, true); // what decides is not at hand
      this.feed(all);
      return;
    }
    const seal = sealerOf(binding.uploads).openSeal(this.state[PAGE_SEAL], currentRequest().identity);
    const signed = !!seal && seal.islandType === typeName(cls) && seal.origin.startsWith(PAGE_ORIGIN);
    if (signed) {
      this.sealed = seal.scope;
      this.here = seal.origin === PAGE_ORIGIN + pathOf(binding.route);
    }
    if (code && !binding.byAddress) {
      const brought = [...this.locks].filter(([key, locked]) => !locked && !(key in address) && !(key in fixed) && (stateAt(this.state, key) ?? undefined) !== undefined).map(([key]) => key);
      this.unsigned = brought.length > 0 && !signed;
      if (signed) this.ask(brought);
      else for (const key of this.locks.keys()) this.locks.set(key, true);
    }
    const fields = [...this.locks];
    // its code may make the list about any of its fields: the address says the ones it names. An action
    // keeps what the user typed in one they can edit, and `Bound` checks it before any seal
    const loads = binding.loading && embeds(cls);
    for (const [name, locked] of fields) if (name in address && (loads || locked || binding.byAddress || !(name in this.state)) && !(this.here && name in this.sealed)) this.put([], name, address[name], this.named);
    // the query string says what the page itself does not, of a field the user cannot edit
    for (const [name, locked] of fields) {
      if (!locked || name.includes("-") || name in address || name in fixed || !says(this.query[name])) continue;
      if (name in this.sealed && canonical(sealedForm(this.state[name])) === canonical(this.sealed[name])) continue;
      this.put([], name, this.asked(name));
    }
    this.feed(all);
    this.guarded = fields.filter(([key, locked]) => (locked || key in address) && !(key in fixed)).map(([key]) => key);
  }

  /** What the lists it embeds are about. */
  private feed(all: ReturnType<typeof levels>): void {
    const { address } = this;
    for (const level of all) {
      const root = !level.path.length;
      for (const name of feeding(level.cls)) {
        if (root && name in this.fixed) continue;
        const key = [...level.path, name].join("-");
        const locked = this.locks.get(key) ?? true;
        const addressed = root && name in address;
        if (this.unsigned && says(level.state[name]) && !addressed) throw new UserFacingException(RELOAD);
        if (key in this.sealed && (locked || addressed) && (this.here || !addressed)) this.put(level.path, name, this.sealed[key], this.signed);
        else if (addressed) this.put(level.path, name, address[name], this.named);
        else if (locked && root && this.asked(name) !== undefined) this.put(level.path, name, this.asked(name));
        else if (locked) {
          if (says(level.state[name])) this.claims.push([...level.path, name]);
          this.put(level.path, name, undefined);
        }
      }
    }
  }

  /** What can be edited NOW, of a page whose code decides it. The server's page (its address, the caller,
   *  what is signed) says what can be edited; that is taken from the request, and it is asked again with it,
   *  until nothing changes. So whatever unlocks a field is something the user could edit. A value stays only
   *  if its field can be edited in the end; what does not settle is locked. */
  private ask(brought: string[]): void {
    const own: Json = {};
    for (const key of this.locks.keys()) {
      const value = key in this.address ? this.address[key] : this.own(key);
      if (value !== undefined && value !== null) own[key] = value;
    }
    const claims = new Map(brought.map((key) => [key, stateAt(this.state, key)] as const).filter(([key, value]) => canonical(value) !== canonical(own[key])));
    const can = (accepted: Set<string>): Set<string> => {
      const page = this.server({ ...own, ...Object.fromEntries([...accepted].map((key) => [key, claims.get(key)])) });
      const asked = page && locks(this.binding.mapper, this.cls, page);
      return new Set(asked ? [...this.locks].filter(([key, locked]) => !locked && asked.get(key) === false).map(([key]) => key) : []);
    };
    const same = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((key) => b.has(key));
    const barred = new Set<string>();
    let taken = new Set<string>();
    let before = taken;
    let editable = can(taken);
    let settled = false;
    for (let round = 0; round < ROUNDS && !settled; round++) {
      const now = new Set([...editable].filter((key) => claims.has(key)));
      if ((settled = same(now, taken))) break;
      [before, taken] = [taken, now];
      editable = can(taken);
    }
    if (!settled) {
      for (const key of [...before, ...taken]) if (before.has(key) !== taken.has(key)) barred.add(key);
      for (let round = 0; round < ROUNDS && !settled; round++) {
        taken = new Set([...taken].filter((key) => !barred.has(key)));
        editable = can(taken);
        const shut = [...taken].filter((key) => !editable.has(key));
        for (const key of shut) barred.add(key);
        settled = !shut.length;
      }
      if (!settled) editable = new Set();
    }
    for (const [key, locked] of this.locks) {
      const shut = locked || !editable.has(key) || barred.has(key);
      this.locks.set(key, shut);
      if (!shut || key in this.address || key in this.fixed) continue;
      const path = key.split("-");
      this.put(path.slice(0, -1), path.at(-1)!, this.own(key), this.signed);
    }
  }

  /** What the server signed of `key`: a long value, as the request says it while it is that one. */
  private own(key: string): unknown {
    const value = this.sealed[key];
    if (!String(value).startsWith(DIGEST)) return value ?? undefined;
    const raw = stateAt(this.state, key);
    return canonical(sealedForm(raw)) === value ? raw : undefined;
  }

  /** What the query string says of a field the user cannot edit: only when the page says nothing. */
  private asked(name: string): unknown {
    if (!says(this.query[name])) return undefined;
    this.saidAlone ??= { page: this.silent() };
    const alone = this.saidAlone;
    if (!says(at(alone.page, name)) && !alone.later) {
      // what fills a field after the hook: the code that builds a tree
      alone.later = true;
      this.silent(alone.page);
    }
    return says(at(alone.page, name)) ? undefined : this.query[name];
  }

  /** Whether what the request says of `key` (`held`, once bound) is what the page's seal, or its address,
   *  says. */
  confirmed(key: string, held: string): boolean {
    const raw = stateAt(this.state, key);
    const addressed = key in this.address;
    if (key in this.sealed && (this.here || !addressed) && canonical(sealedForm(raw)) === canonical(this.sealed[key])) return true;
    const said = addressed ? this.address[key] : this.asked(key);
    return said !== undefined && said !== null && [held, canonical(raw)].includes(canonical(said));
  }

  private put(path: string[], name: string, value: unknown, by?: Set<string>): void {
    if (!path.length) by?.add(name);
    let level = this.state;
    for (const [i, step] of path.entries()) {
      delete level[[...path.slice(i), name].join("-")];
      const nested = level[step];
      const isMap = nested !== null && typeof nested === "object" && !Array.isArray(nested);
      if (!isMap && value === undefined) return;
      level = level[step] = isMap ? { ...(nested as Json) } : {};
    }
    delete level[name];
    if (value !== undefined && value !== null) level[name] = value;
  }

  /** What it signed itself; what the address names, that anybody writes; and nothing of the query. */
  private readonly signed = new Set<string>();
  private readonly named = new Set<string>();

  /** Of a field a definition file keeps from the caller: what the page signed is written, or its lists would lose
   *  what they are about. What the address names only says what is shown or what a list is about, and never takes the
   *  place of a value the server has. */
  written(instance: object): Set<string> {
    const feeds = new Set(feeding(this.cls));
    const fixed = Object.keys(this.fixed).filter((name) => this.fixed[name] !== undefined && this.fixed[name] !== null);
    return new Set([...this.signed, ...fixed, ...[...this.named].filter((name) => (this.binding.loading || feeds.has(name)) && declaresNothing((instance as Json)[name]))]);
  }

  /** Refuses the request when it claims a value the page itself does not say. */
  check(instance: object): void {
    for (const claim of this.claims) {
      const value = claim.reduce<unknown>((at, step) => (at as Json | null | undefined)?.[step], instance);
      if (!says(value)) throw new MateuForbiddenException(`Forbidden: ${typeName(this.cls)}: the request says '${claim.join("-").slice(0, 60)}', which only the page can`);
    }
  }
}

/** Whether a page may show a list at all: it embeds one, or has code of its own (an action may open one). */
function opens(cls: Function): boolean {
  if (embeds(cls)) return true;
  for (let proto = cls.prototype as object | null; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto) as object | null)
    if (Object.getOwnPropertyNames(proto).some((n) => n !== "constructor" && typeof Object.getOwnPropertyDescriptor(proto, n)?.value === "function")) return true;
  return false;
}

/** `component`, a page of type `cls`, with the seal of what the server says it is about. `address`:
 *  undefined for a page drawn inside another, which answers on `route`. */
export function sealed(uploads: Uploads | undefined, cls: Function | undefined, component: Json, address: Json | undefined, route: string | null | undefined): Json {
  const initial = component["initialData"] as Json | undefined;
  if (!cls || !initial || component["type"] !== "ServerSide") return component;
  const said = address ?? currentRequest().binding?.addressAt(route, typeName(cls));
  const seal = said && pageSealOf(uploads, cls, initial, said, route);
  return seal ? { ...component, initialData: { ...initial, [PAGE_SEAL]: seal } } : component;
}

/** The seal of a page's own values, from the state it is answered with: those its address does not say. */
function pageSealOf(uploads: Uploads | undefined, cls: Function, initial: Json, address: Json, route: string | null | undefined): string | undefined {
  const binding = currentRequest().binding;
  // a page that did not come through here may say whatever the request did
  if (!opens(cls) || (binding && !binding.known.some((root) => root.constructor === cls))) return undefined;
  const doubtful = !!binding && binding.pages.some((p) => p.disagrees(binding));
  const before = binding?.pages.find((p) => p.page.constructor === cls)?.sealed ?? {};
  const feeds = new Set(levels(cls, initial).flatMap((l) => feeding(l.cls).map((n) => [...l.path, n].join("-"))));
  const scope: Json = {};
  // one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and a
  // request of a page nobody signed says nothing new
  const code = byCode(cls);
  if (code && binding?.pages.some((p) => p.page.constructor === cls && p.unsigned)) return undefined;
  for (const [key, locked] of binding ? locks(binding.mapper, cls) : []) {
    let value = stateAt(initial, key);
    if (value === undefined) continue; // what the caller may not see is not in the state: nor in its signature
    if (key in address ? canonical(value) === canonical(address[key]) : !(locked || code)) continue;
    // nothing to say: the list has no parent, and a request that claims one is refused
    if (feeds.has(key) && !says(value)) continue;
    if (!feeds.has(key)) value = sealedForm(value);
    // in doubt, what the page says may have been made of what only the request said: nothing new
    if (!doubtful || (key in before && canonical(before[key]) === canonical(value))) scope[key] = value ?? null;
  }
  if (!code && Object.values(scope).every((v) => v === null || v === "")) return undefined;
  return sealerOf(uploads).issueSeal(typeName(cls), PAGE_ORIGIN + pathOf(route), scope, currentRequest().identity);
}
