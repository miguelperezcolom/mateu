// `@subresource`: a record's sub-listings, placed in its tabs (several stacked in one tab), given the
// parent as context, lazy by default and counted on the tab when eager — and the embedded
// orchestrator island they render as (Java's Subresources + EmbeddedOrchestratorFieldBuilder,
// Python's subresources).
import { unreadable } from "./fieldAccess.js";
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

/** The context names whose value the host takes from a field the caller may not read. */
export function unreadableContext(f: FieldInfo, host: object): string[] {
  const hidden = unreadable(host.constructor);
  const bound = (markerOf(f)?.context ?? []).map((b) => b.split("=")).filter(([, source]) => source && hidden.includes(source.trim()));
  return [...hidden, ...bound.map(([target]) => target!.trim())];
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
