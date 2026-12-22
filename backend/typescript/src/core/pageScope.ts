// What a page says a list it embeds is about comes from the page's address and from the server, never
// from the request.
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
import type { Json } from "../dtos/build.js";
import { MateuForbiddenException } from "../uidl/messages.js";
import { classMarker } from "../uidl/meta.js";
import { nestedStateOf } from "./nestedState.js";
import { viewFields } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest } from "./request.js";
import { PAGE_ORIGIN, sealerOf, simpleOwnFields } from "./scopeSeals.js";
import { fieldClass, isOrchestrator, isSubresource, markerOf } from "./subresources.js";
import type { Uploads } from "./uploads.js";

/** The state key a page's seal travels under. */
export const PAGE_SEAL = "_pageSeal";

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
  const classReadOnly = classMarker<boolean>(cls, "readOnly") === true;
  const out = new Map(fields.filter((f) => named.has(f.name) && !fieldClass(f)).map((f) => [f.name, classReadOnly || f.has("readOnly") || f.marker("hidden") === true] as const));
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

  constructor(uploads: Uploads | undefined, private readonly cls: Function, state: Json | null | undefined, address: Json, route: string | null | undefined, query: Json = {}) {
    this.state = { ...(state ?? {}) };
    const all = levels(cls, this.state);
    if (!all.length) return;
    const seal = sealerOf(uploads).openSeal(this.state[PAGE_SEAL], currentRequest().identity);
    const own = seal && seal.islandType === typeName(cls) && seal.origin.startsWith(PAGE_ORIGIN) ? seal : undefined;
    const here = own?.origin === PAGE_ORIGIN + pathOf(route);
    for (const level of all) {
      for (const [name, locked] of feeding(level.cls)) {
        const key = [...level.path, name].join("-");
        const addressed = !level.path.length && name in address;
        if (own && key in own.scope && (here || !addressed)) this.put(level.path, name, own.scope[key]);
        else if (addressed) this.put(level.path, name, address[name]);
        else if (locked && !level.path.length && says(query[name])) this.put(level.path, name, query[name]);
        else if (locked) {
          if (says(level.state[name])) this.claims.push([...level.path, name]);
          this.put(level.path, name, undefined);
        }
      }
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
  const scope: Json = {};
  for (const level of levels(cls, initial)) {
    for (const [name, locked] of feeding(level.cls)) {
      const value = level.state[name];
      if (!says(value) || typeof value === "object") continue;
      if (!level.path.length && name in address ? String(address[name]) === String(value) : !locked) continue;
      scope[[...level.path, name].join("-")] = value;
    }
  }
  if (!Object.keys(scope).length) return undefined;
  return sealerOf(uploads).issueSeal(typeName(cls), PAGE_ORIGIN + pathOf(route), scope, currentRequest().identity);
}
