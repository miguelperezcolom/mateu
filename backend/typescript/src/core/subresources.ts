// `@subresource`: a record's sub-listings, placed in its tabs (several stacked in one tab), given the
// parent as context, lazy by default and counted on the tab when eager — and the embedded
// orchestrator island they render as (Java's Subresources + EmbeddedOrchestratorFieldBuilder,
// Python's subresources).
import { currentRequest } from "./request.js";
import type { Json } from "../dtos/build.js";
import { CrudBase, ListingBase, listingTypes, ListingData } from "../uidl/crud.js";
import type { SubresourceOptions } from "../uidl/decorators.js";
import { isEditableView } from "../uidl/editableViews.js";
import { classMarker } from "../uidl/meta.js";
import type { TabGroup } from "./mapper/mapper.js";
import { camelCase, humanizeConstant } from "./naming.js";
import { enumName, viewFields, type FieldInfo } from "./reflection.js";
import { typeName, type MateuRegistry } from "./registry.js";
import { chainParams, shows } from "./routedTabs.js";
import { trimSlashes } from "./paths.js";

export const EMBEDDED_MARKER = "_embeddedMediator";
export const INLINE_MARKER = "_inline";
export const HIDE_TITLE_MARKER = "_hideTitle";
export const SCOPE_MARKER = "_scope";
export const LAZY_MARKER = "_lazy";

export type SubresourceMarker = Required<Omit<SubresourceOptions, "show">> & { show?: string };

/** A listing, a crud or an editable view a field can embed as an island (Java's MultiView). */
export function isOrchestrator(cls: Function | undefined): boolean {
  if (!cls) return false;
  return cls.prototype instanceof CrudBase || listingTypes(cls) !== undefined || isEditableView(cls);
}

export function markerOf(f: FieldInfo): SubresourceMarker | undefined {
  return f.marker<SubresourceMarker>("subresource");
}

export function isSubresource(f: FieldInfo): boolean {
  return markerOf(f) !== undefined;
}

/** The class a field holds, when it holds an instance of a class. */
export function fieldClass(f: FieldInfo): Function | undefined {
  return f.type.kind === "class" ? f.type.cls : undefined;
}

/** `gateways` → "Gateways". */
function label(spec: string): string {
  return humanizeConstant(spec.replace(/-/g, " "));
}

/** Java's Humanizer.toKebabCase: `internetGateways` → `internet-gateways`. */
function kebab(spec: string): string {
  return spec
    .trim()
    .replace(/(?<=[a-z0-9])(?=[A-Z])/g, "-")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

/** Moves every sub-resource field into the tab it names — an existing one matched by key or label,
 * else a new one at the end — after that tab's own fields, in `order`; one whose `show` flag is off
 * is left out (Java's Subresources.place). `groups` changes in place. */
export function place(groups: TabGroup[], movable: FieldInfo[]): void {
  const byTab = new Map<string, FieldInfo[]>();
  for (const f of movable.filter((x) => shows(markerOf(x)!.show))) {
    const spec = markerOf(f)!.tab || camelCase(f.name);
    if (!byTab.has(spec)) byTab.set(spec, []);
    byTab.get(spec)!.push(f);
  }
  for (const [spec, fields] of byTab) {
    fields.sort((a, b) => markerOf(a)!.order - markerOf(b)!.order);
    const lower = spec.toLowerCase();
    let target = groups.find((g) => lower === (g.key ?? "").toLowerCase() || lower === g.name.toLowerCase() || label(spec).toLowerCase() === g.name.toLowerCase());
    if (!target) {
      target = { name: label(spec), open: false, key: kebab(spec), shortcut: "", fields: [] };
      groups.push(target);
    }
    target.fields.push(...fields);
  }
}

function simple(value: unknown, f?: FieldInfo): unknown {
  if (f?.type.kind === "enum") return enumName(f.type.enum, value);
  if (["string", "number", "boolean"].includes(typeof value)) return value;
  return undefined;
}

/** The parent, as the sub-listing's context: the request route's path parameters, the host's
 * simple field values whose names the listing also has, and the explicit `context` bindings
 * (Java's Subresources.context). */
export function context(f: FieldInfo, host: object | null | undefined): Json {
  const cls = fieldClass(f);
  const listingFields = new Set(cls ? viewFields(cls).map((x) => x.name) : []);
  const out: Json = {};
  for (const [name, value] of Object.entries(chainParams())) if (listingFields.has(name)) out[name] = value;
  if (host) {
    const hostFields = viewFields(host.constructor as Function);
    const values = host as Json;
    for (const h of hostFields) {
      if (h.name === f.name || !listingFields.has(h.name)) continue;
      const value = simple(values[h.name], h);
      if (value !== undefined && value !== null) out[h.name] = value;
    }
    for (const binding of markerOf(f)?.context ?? []) {
      const eq = binding.indexOf("=");
      const target = (eq < 0 ? binding : binding.slice(0, eq)).trim();
      const source = (eq < 0 ? target : binding.slice(eq + 1)).trim() || target;
      const bound = hostFields.find((h) => h.name === source);
      if (!bound) throw new Error(`Subresource ${f.name}: context '${binding}' names ${source}, which ${host.constructor.name} does not have`);
      const value = simple(values[bound.name], bound);
      if (value !== undefined && value !== null) out[target] = value;
    }
  }
  return out;
}

/** In an embedded list's state: its page gave it a parent and that parent is empty, so it shows no
 * rows and its store is not asked, to read or to write ("new" on a record not stored yet). */
export const NO_PARENT_MARKER = "_noParent";

/** No parent: nothing, or blank text; and, when nothing loaded it (not the route, not the store), a
 * number left at 0 (`bookingId = 0` nobody set). false is a value. */
export function isEmpty(value: unknown, loaded = true): boolean {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return true;
  return !loaded && typeof value === "number" && value === 0;
}

/** Whether the page gives the embedded list `f` its parent and leaves it empty where that cannot be
 * the user's choice still to make. The parents a page gives: its fields named as one of the list's
 * own, and the sub-resource's `context` pairs. They count on a record the framework draws (a crud's
 * form, a new row); on another page only those the user cannot edit (read-only, plain text, hidden
 * for good, the whole page read-only, or named by the route). No parent: none of them has a value
 * and one counts; on a record not stored yet, also one empty explicit `context` source. `given`:
 * what the list starts with (its context, and what the page's own code set on it). */
export function hasNoParent(f: FieldInfo, host: object | null | undefined, given: Json, crudMode: string | null | undefined): boolean {
  const cls = fieldClass(f);
  if (!cls) return false;
  const pairs: [string, string][] = [];
  for (const binding of markerOf(f)?.context ?? []) {
    const eq = binding.indexOf("=");
    const target = (eq < 0 ? binding : binding.slice(0, eq)).trim();
    pairs.push([target, (eq < 0 ? target : binding.slice(eq + 1)).trim() || target]);
  }
  return noParent(cls, host, given, pairs, crudMode, f.name, !markerOf(f));
}

/** Whether the user cannot edit `f` on `host`. */
function isLocked(host: object, f: FieldInfo): boolean {
  const whole = classMarker<boolean>(host.constructor, "readOnly") === true || classMarker<boolean>(host.constructor, "plainText") === true;
  const hidden = f.marker("hidden");
  return whole || f.has("readOnly") || f.has("plainText") || (hidden !== undefined && !(typeof hidden === "string" && hidden));
}

/** Whether `host` gives a list of `listType` its parent and that parent is empty, where it cannot be
 * the user's choice still to make. The parents: the declared `pairs` (target, source) if any, else
 * `host`'s fields named as one of the list's own. They all count on a record the framework draws
 * (`mode`); on another page only those the user cannot edit (read-only, plain text, hidden for good,
 * the whole page read-only, or named by the route). No parent: none of them has a value and one
 * counts; on a record not stored yet, also one empty declared source. A value the page's code set
 * only in another field of the list is a filter, not a parent. */
export function noParent(listType: Function, host: object | null | undefined, given: Json, pairs: [string, string][] = [], mode?: string | null, skip?: string, built = false): boolean {
  if (!host) return false;
  const listingFields = new Set(viewFields(listType).map((x) => x.name));
  const hostFields = viewFields(host.constructor as Function);
  const parents = new Map<string, string>();
  if (pairs.length > 0) for (const [target, source] of pairs) parents.set(target, source);
  // a declared context names the parents; then a field of the same name is a filter, not a parent
  else for (const h of hostFields) if (h.name !== skip && listingFields.has(h.name)) parents.set(h.name, h.name);
  if (parents.size === 0) return false; // not a child list: an independent crud embedded in a page
  const pathNames = new Set(Object.keys(chainParams()));
  if (built && pairs.length === 0) {
    // a list the code builds: a value it was handed that is also on screen says whose list it is
    const onScreen = new Set<string>(Object.values(chainParams()).filter((v) => !isEmpty(v)).map(String));
    const h = host as Json;
    // what the user cannot have typed: a stored record, whole; of a page, or of a record rebuilt from the
    // request with no stored one, the fields they cannot edit (and that record's id)
    const { record } = currentRequest().pageValues ?? {};
    const rebuilt = currentRequest().onScreen?.instance === host && currentRequest().onScreen?.record === true;
    const kept = record ? record.stored : (mode === "view" || mode === "edit") && !rebuilt ? host : undefined;
    const from = (kept ?? host) as Json;
    for (const f of viewFields(from.constructor as Function)) {
      const v = from[f.name];
      if (!kept && !isLocked(host, f) && !(rebuilt && f.name === "id")) continue;
      if ((typeof v === "string" || typeof v === "number") && !isEmpty(v, false)) onScreen.add(String(v));
    }
    if (Object.entries(given).some(([k, v]) => !k.startsWith("_") && (typeof v === "string" || typeof v === "number") && !isEmpty(v, false) && onScreen.has(String(v)))) return false;
    // a name filled on screen and left empty in the list was not handed over: not a parent
    for (const [w, source] of [...parents.entries()]) if (isEmpty(given[w], false) && !isEmpty(h[source], false)) parents.delete(w);
    if (parents.size === 0) return false;
  }
  let counts: string[];
  if (mode) counts = [...parents.keys()];
  else {
    const locked = new Set(hostFields.filter((h) => isLocked(host, h)).map((h) => h.name));
    counts = [...parents.entries()].filter(([w, source]) => locked.has(source) || pathNames.has(w)).map(([w]) => w);
  }
  const loaded = mode === "view" || mode === "edit"; // a stored record gave its values
  const empty = (w: string) => isEmpty(given[w], loaded || pathNames.has(w));
  if (mode === "new" && pairs.some(([w]) => empty(w))) return true;
  return counts.length > 0 && [...parents.keys()].every(empty);
}

/** The rows an eager sub-listing has for this parent, or undefined when it cannot tell (an
 * asynchronous source is not counted: the page is mapped synchronously). */
function rows(f: FieldInfo, host: object): number | undefined {
  const cls = fieldClass(f);
  if (!cls) return undefined;
  try {
    const listing = new (cls as new () => object)() as Json;
    Object.assign(listing, context(f, host));
    if (listing instanceof CrudBase) {
      const all = (listing as unknown as CrudBase<unknown>).fetch("");
      return Array.isArray(all) ? all.length : undefined;
    }
    if (listing instanceof ListingBase) {
      const data = (listing as unknown as ListingBase<unknown>).search({ searchText: "", filters: null, pageable: { page: 0, size: 1, sort: [] } });
      if (data instanceof ListingData) return data.totalElements ?? data.rows.length;
      return Array.isArray(data) ? data.length : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** The tab badge for its EAGER sub-resources: their rows summed (Java's Subresources.badge). */
export function badge(fields: FieldInfo[], host: object): string | undefined {
  let total = 0;
  let counted = false;
  for (const f of fields) {
    const m = markerOf(f);
    if (!m || String(m.load).toUpperCase() !== "EAGER") continue;
    const n = rows(f, host);
    if (n !== undefined) {
      total += n;
      counted = true;
    }
  }
  return counted ? String(total) : undefined;
}

/** The sub-listing's title: its type's title, else the field name humanized. */
export function title(f: FieldInfo): string {
  const cls = fieldClass(f);
  const declared = cls ? classMarker<string>(cls, "title") : undefined;
  return declared && declared.trim() ? declared : humanizeConstant(camelCase(f.name));
}

/** The crud a sub-resource island addresses: `/_subresource/<Host>/<field>` names a registered
 * host holding a `@subresource` field of that name whose type is the request's server-side type.
 * `[type, base route]`. */
export function islandCrud(registry: MateuRegistry, route: string | null | undefined, serverSideType: string | null | undefined): [Function, string] | undefined {
  const parts = trimSlashes((route ?? "").split("?")[0]!).split("/");
  if (parts.length !== 3 || parts[0] !== "_subresource" || !serverSideType) return undefined;
  const host = registry.byTypeName(parts[1]);
  if (!host) return undefined;
  for (const f of viewFields(host)) {
    const cls = fieldClass(f);
    if (camelCase(f.name) === parts[2] && isSubresource(f) && cls && typeName(cls) === serverSideType) return [cls, "/" + parts.join("/")];
  }
  return undefined;
}

/** The value's SIMPLE fields, non-null: what the island's first render starts with. */
export function seedState(value: object): Json {
  const out: Json = {};
  for (const [name, member] of Object.entries(value)) {
    if (name.startsWith("_") || member === null || member === undefined) continue;
    if (["string", "number", "boolean"].includes(typeof member)) out[name] = member;
  }
  return out;
}
