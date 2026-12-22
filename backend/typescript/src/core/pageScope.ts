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
// - the address: the path parameters of the route (its query string, for a field the user cannot edit);
// - a field the user can edit: the request — it is what the user typed;
// - a field the user cannot edit (`@readOnly`, `@hidden`): what the page itself says. When it says
//   nothing and the request claims a value, the request is refused: a list with no parent may list all.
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
import { MateuForbiddenException } from "../uidl/messages.js";
import { classMarker } from "../uidl/meta.js";
import { nestedStateOf } from "./nestedState.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, type RunActionRq } from "./request.js";
import { CollectionDetail, Dashboard, Welcome } from "../uidl/archetypes.js";
import { CalendarPage, DataManagement, Foldout, GanttPage, GeneralOverview, ItemOverview, TodoList } from "../uidl/archetypePages.js";
import { isEditableView } from "../uidl/editableViews.js";
import { PAGE_ORIGIN, sealerOf, simpleOwnFields } from "./scopeSeals.js";
import { fieldClass, isOrchestrator, isSubresource, markerOf } from "./subresources.js";
import type { Uploads } from "./uploads.js";

/** The state key a page's seal travels under. */
export const PAGE_SEAL = "_pageSeal";

/** What the binder knows of the request in flight, and the page objects it vouches for. */
export interface PageBinding {
  uploads: Uploads | undefined;
  route: string | null | undefined;
  sent: Json;
  loading: boolean;
  address: Json;
  query: Json;
  /** Page objects bound here, loaded by the store, or built by a page that agrees with its address. */
  known: object[];
  /** The pages bound from this request's state (not records). */
  pages: Bound[];
}

export function bindingOf(uploads: Uploads | undefined, rq: RunActionRq, address: Json): PageBinding {
  return { uploads, route: rq.route, sent: { ...(rq.componentState ?? {}) }, loading: !rq.actionId || rq.actionId === "__load__", address, query: currentRequest().query ?? {}, known: [], pages: [] };
}

const isObject = (v: unknown): v is object => typeof v === "object" && v !== null;

/** `made`, which the application's store loaded: the lists it embeds may be sealed for what it says. Never
 *  for an object filled from the request, nor for one a page built (`built`). */
export function fromServer<T>(made: T): T {
  if (isObject(made)) currentRequest().binding?.known.push(made);
  return made;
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
  values(instance: object, state: Json): void;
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
  const page = new Page(binding, instance.constructor, state, how.record === true, how.fixed ?? {});
  writer.values(instance, page.state);
  // as bound: what the page's code does with it from here on is its own
  if (!how.record) binding.pages.push(new Bound(instance, page, writer));
  binding.known.push(instance);
  writer.hook(instance);
  if (!how.record) page.check(instance);
}

/** A page bound from the request, and what of it only the request says. */
export class Bound {
  readonly sealed: Json;
  private readonly held: Json;
  private readonly loose: [string, unknown][];
  private doubt: boolean | undefined;

  constructor(readonly page: object, rule: Page, private readonly writer: Writer) {
    this.sealed = rule.sealed;
    this.held = Object.fromEntries(rule.keys.map((key) => [key, at(page, key)]));
    this.loose = Object.entries(rule.loose).filter(([key]) => says(this.held[key]));
  }

  /** What the page held in `key` once bound, before its own code ran. */
  bound(key: string): unknown {
    return this.held[key];
  }

  /** Whether some field of it holds what only the request says. */
  disagrees(binding: PageBinding): boolean {
    return (this.doubt ??= this.find(binding));
  }

  private find(binding: PageBinding): boolean {
    let fresh: object | undefined;
    for (const [key, named] of this.loose) {
      const value = this.held[key];
      if (same(value, named) || (key in this.sealed && same(value, this.sealed[key]))) continue;
      if (says(named)) return true; // the address says another
      fresh ??= this.fresh(binding);
      if (!same(value, at(fresh, key))) return true;
    }
    return false;
  }

  /** The page as it is at this address when the request says nothing. */
  private fresh(binding: PageBinding): object {
    try {
      const page = new (this.page.constructor as new () => object)();
      withOverride({ binding: { ...binding, sent: {}, loading: true, known: [], pages: [] } }, () => bind(this.writer, page, {}));
      return page;
    } catch {
      return {}; // a page that cannot say vouches for nothing
    }
  }
}

function same(value: unknown, other: unknown): boolean {
  if (!says(other)) return false;
  return String(value) === String(other) || (typeof value === "number" && value === Number(other));
}

/** The value of the field a dash path names (`section-parentId`). */
function at(page: object | undefined, key: string): unknown {
  return key.split("-").reduce<unknown>((value, step) => (value as Json | null | undefined)?.[step], page);
}

/** What a state says of `key`, nested or flattened. */
function stateAt(state: Json, key: string): unknown {
  const path = key.split("-");
  let level: unknown = state;
  for (const [i, step] of path.entries()) {
    if (!isObject(level)) return undefined;
    const flat = (level as Json)[path.slice(i).join("-")];
    if (says(flat)) return flat;
    level = (level as Json)[step];
  }
  return level;
}

/** A crud's or a listing's OWN fields: what the page it is embedded in sealed (`fixed`), else what the
 *  address names, else (a field that is no page's context) the state its page sent. */
export function bindList(cls: Function, list: object, state: Json | null | undefined, fixed: Json | undefined): void {
  const address = currentRequest().binding?.address ?? {};
  const own = list as Json;
  for (const { name } of viewFields(cls)) {
    if (fixed && name in fixed) continue;
    const value = name in address ? address[name] : state?.[name];
    if (value !== undefined && value !== null && (own[name] === null || own[name] === undefined)) own[name] = value;
  }
}

/** The framework's pages whose content their own methods build. */
const TREE_BUILDERS: Function[] = [Dashboard, Welcome, CollectionDetail, Foldout, ItemOverview, GeneralOverview, TodoList, CalendarPage, GanttPage, DataManagement];

/** Whether a page's code builds what it shows: the list it embeds may be about any of its fields. */
export function buildsItsTree(cls: Function): boolean {
  return typeof (cls.prototype as { component?: unknown } | undefined)?.component === "function" || TREE_BUILDERS.some((b) => cls === b || cls.prototype instanceof b);
}

/** A field the user is shown and cannot edit, or is not shown. */
const lockedField = (f: ReturnType<typeof viewFields>[number], classReadOnly: boolean): boolean => classReadOnly || f.has("readOnly") || f.has("plainText") || f.marker("hidden") === true;

/** Every simple field of `cls` and of the sections it nests: its key, and whether the user cannot edit it. */
function said(cls: Function, prefix = "", within: Function[] = []): [string, boolean][] {
  const classReadOnly = classMarker<boolean>(cls, "readOnly") === true;
  return viewFields(cls).flatMap((f): [string, boolean][] => {
    const nested = fieldClass(f);
    if (!nested) return [[prefix + f.name, lockedField(f, classReadOnly)]];
    return nested === cls || within.includes(nested) || isOrchestrator(nested) || isSubresource(f) ? [] : said(nested, `${prefix}${f.name}-`, [...within, cls]);
  });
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

const cache = new WeakMap<Function, Map<string, boolean>>();

/** `cls`'s fields that say what a list it embeds is about → whether the user cannot edit them. Empty
 *  for a page that embeds none. */
export function feeding(cls: Function): Map<string, boolean> {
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
  const classReadOnly = classMarker<boolean>(cls, "readOnly") === true;
  const out = new Map(fields.filter((f) => named.has(f.name) && !fieldClass(f)).map((f) => [f.name, lockedField(f, classReadOnly)] as const));
  cache.set(cls, out);
  return out;
}

/** `cls` and the sections it nests that embed a list, each with where it is and its state. */
function levels(cls: Function, state: Json, path: string[] = [], within: Function[] = []): { cls: Function; path: string[]; state: Json }[] {
  const out = feeding(cls).size ? [{ cls, path, state }] : [];
  for (const f of viewFields(cls)) {
    const nested = fieldClass(f);
    if (nested && nested !== cls && !within.includes(nested) && !isOrchestrator(nested) && !isSubresource(f)) {
      out.push(...levels(nested, nestedStateOf(state, f.name) ?? {}, [...path, f.name], [...within, cls]));
    }
  }
  return out;
}

const says = (v: unknown): boolean => v !== null && v !== undefined && v !== "" && v !== 0;
const pathOf = (route: string | null | undefined): string => normalizeRoute((route ?? "").split("?")[0]);

/** One request's page: the state it may be bound from, and what is still to check once it is. */
export class Page {
  state: Json;
  private readonly claims: string[][] = [];

  /** The values the page's own seal says. */
  readonly sealed: Json = {};
  /** The fields the request still says though the user cannot edit them, or the address names them → what
   *  the address says. */
  readonly loose: Json = {};
  /** Every simple field, to know later what the page's code changed. */
  readonly keys: string[] = [];

  constructor(binding: PageBinding, private readonly cls: Function, state: Json | null | undefined, record: boolean, fixed: Json) {
    this.state = { ...(state ?? {}) };
    const all = levels(cls, this.state);
    if (record && !all.length) return;
    const address = record ? {} : binding.address;
    let here = false;
    const seal = record ? undefined : sealerOf(binding.uploads).openSeal(this.state[PAGE_SEAL], currentRequest().identity);
    if (seal && seal.islandType === typeName(cls) && seal.origin.startsWith(PAGE_ORIGIN)) {
      this.sealed = seal.scope;
      here = seal.origin === PAGE_ORIGIN + pathOf(binding.route);
    }
    const fields = record ? [] : said(cls);
    this.keys = fields.map(([key]) => key);
    if (!record && binding.loading && embeds(cls)) {
      // its code may make the list about any of its fields: on a load the address says the ones it names.
      // An action keeps what the user typed, and `Bound` checks it before any seal
      for (const name of this.keys) if (name in address && !(here && name in this.sealed)) this.put([], name, address[name]);
    }
    for (const level of all) {
      const root = !level.path.length;
      for (const [name, locked] of feeding(level.cls)) {
        if (root && name in fixed) continue;
        const key = [...level.path, name].join("-");
        const addressed = root && name in address;
        if (key in this.sealed && (here || !addressed)) this.put(level.path, name, this.sealed[key]);
        else if (addressed) this.put(level.path, name, address[name]);
        else if (locked && root && !record && says(binding.query[name])) this.put(level.path, name, binding.query[name]);
        else if (locked) {
          if (says(level.state[name])) this.claims.push([...level.path, name]);
          this.put(level.path, name, undefined);
        }
      }
    }
    for (const [key, locked] of fields) {
      const value = stateAt(this.state, key);
      if (!says(value) || !(locked || key in address) || key in fixed) continue;
      if (key in this.sealed && same(value, this.sealed[key])) continue;
      if (key in address || !same(value, binding.query[key])) this.loose[key] = address[key];
    }
  }

  private put(path: string[], name: string, value: unknown): void {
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

  /** Refuses the request when it claims a value the page itself does not say. */
  check(instance: object): void {
    for (const claim of this.claims) {
      const value = claim.reduce<unknown>((at, step) => (at as Json | null | undefined)?.[step], instance);
      if (!says(value)) throw new MateuForbiddenException(`Forbidden: ${typeName(this.cls)}: the request says '${claim.join("-").slice(0, 60)}', which only the page can`);
    }
  }
}

/** The seal of a page's own values, from the state it is answered with: those its address does not say. */
export function pageSealOf(uploads: Uploads | undefined, cls: Function, initial: Json, address: Json, route: string | null | undefined): string | undefined {
  if (!embeds(cls)) return undefined;
  const binding = currentRequest().binding;
  const bound = binding?.pages.find((p) => p.page.constructor === cls);
  const doubtful = !!binding && !!bound && bound.disagrees(binding);
  const scope: Json = {};
  for (const [key, locked] of said(cls)) {
    const value = stateAt(initial, key);
    if (!says(value) || typeof value === "object" || (key in address ? same(value, address[key]) : !locked)) continue;
    // what the server says: it was sealed, or its code set it (never what the request alone says)
    if (!doubtful || !same(value, bound!.bound(key))) scope[key] = value;
  }
  if (!Object.keys(scope).length) return undefined;
  return sealerOf(uploads).issueSeal(typeName(cls), PAGE_ORIGIN + pathOf(route), scope, currentRequest().identity);
}
