import { humanizeConstant } from "./naming.js";
// Introspection over user classes: their fields in declaration order with their markers and
// their (declared or inferred) types, and their decorated methods. The TypeScript analogue of
// Java reflection / Python type hints: the type is DECLARED by a decorator, or INFERRED from the
// field's initial value on a fresh instance.
import { metaOf, type Ctor, type Markers } from "../uidl/meta.js";

export type EnumLike = Record<string, string | number>;

export type FieldType =
  | { kind: "string" | "integer" | "number" | "bool" | "date" | "dateTime" | "time" }
  | { kind: "enum"; enum: EnumLike }
  | { kind: "list"; of: FieldType }
  | { kind: "class"; cls: Ctor }
  | { kind: "component" }
  | { kind: "map" }
  | { kind: "unknown" };

export class FieldInfo {
  constructor(
    readonly name: string,
    readonly type: FieldType,
    readonly markers: Markers,
    /** The class whose fields were asked for. */
    readonly owner?: Function,
  ) {}

  has(marker: string): boolean {
    return this.markers[marker] !== undefined && this.markers[marker] !== false;
  }

  marker<T = unknown>(marker: string): T | undefined {
    return this.markers[marker] as T | undefined;
  }
}

/** The members a value carries that are a Mateu component (fluent tree node). */
export const COMPONENT = Symbol.for("mateu.component");

export function isComponent(value: unknown): boolean {
  return typeof value === "object" && value !== null && (value as Record<symbol, unknown>)[COMPONENT] === true;
}

/** Field names a framework base class owns (never user fields). */
const FRAMEWORK_FIELDS = new WeakMap<Function, Set<string>>();

export function frameworkFields(cls: Function, names: string[]): void {
  FRAMEWORK_FIELDS.set(cls, new Set(names));
}

function isFrameworkField(cls: Function, name: string): boolean {
  for (let c: Function | null = cls; c && c !== Function.prototype; c = Object.getPrototypeOf(c)) {
    if (FRAMEWORK_FIELDS.get(c)?.has(name)) return true;
  }
  return false;
}

export function enumMembers(e: EnumLike): { name: string; value: string | number }[] {
  return Object.keys(e)
    .filter((k) => !/^\d+$/.test(k))
    .map((k) => ({ name: k, value: e[k]! }));
}

/** The member NAME of an enum value (the wire sends enums by name, like the other servers). */
export function enumName(e: EnumLike, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  for (const m of enumMembers(e)) if (m.value === value || m.name === value) return m.name;
  return String(value);
}

/** Whether a member's value is a TEXT for people (`{SEDAN: "Sedan (3)"}`) rather than another
 *  spelling of the member (`{DEP: "dep"}`): it says more than the name, as words. */
export function isEnumText(name: string, value: string | number): value is string {
  if (typeof value !== "string" || value === name) return false;
  if (/[^\p{L}\p{N}_.\-]/u.test(value)) return true;
  const plain = (s: string) => s.replace(/[_.\-]/g, "").toLowerCase();
  return plain(value) !== plain(name) && /^\p{Lu}.*\p{Ll}/u.test(value);
}

/** What the screen shows of a member: its text, else its name — as written when it is already words
 *  ("Hotel Marisol"), else humanized. */
export function enumLabel(name: string, value: string | number): string {
  if (isEnumText(name, value)) return value;
  return /\s/.test(name.trim()) ? name : humanizeConstant(name);
}

/** Whether the code speaks of an enum by its member NAMES: what it had put in the field says so,
 *  and with nothing there, values that are texts for people are not what a program compares. */
function speaksNames(e: EnumLike, current: unknown): boolean {
  const members = enumMembers(e);
  const held = Array.isArray(current) || current instanceof Set ? [...(current as Iterable<unknown>)][0] : current;
  if (held !== undefined && held !== null && held !== "") return !members.some((m) => m.value === held) && members.some((m) => m.name === held);
  return members.length > 0 && members.every((m) => m.name === m.value || isEnumText(m.name, m.value));
}

/** What the field gets from the wire: the same kind of value the code had assigned to it — the
 *  member's value (a TypeScript `enum`), or its name (`{SEDAN: "Sedan (3)"}`). */
export function enumValue(e: EnumLike, raw: unknown, current?: unknown): string | number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  for (const m of enumMembers(e)) if (m.name === raw || m.value === raw) return speaksNames(e, current) ? m.name : m.value;
  return undefined;
}

export function typeFromDeclaration(declared: unknown): FieldType | undefined {
  if (declared === undefined) return undefined;
  if (typeof declared === "string") return { kind: declared } as FieldType;
  if (typeof declared === "function") return { kind: "class", cls: declared as Ctor };
  if (typeof declared === "object" && declared !== null) {
    const d = declared as Record<string, unknown>;
    if ("kind" in d) return d as FieldType;
    return { kind: "enum", enum: d as EnumLike };
  }
  return undefined;
}

export function inferType(value: unknown): FieldType {
  if (value === null || value === undefined) return { kind: "string" };
  if (typeof value === "string") return { kind: "string" };
  if (typeof value === "boolean") return { kind: "bool" };
  if (typeof value === "bigint") return { kind: "integer" };
  if (typeof value === "number") return Number.isInteger(value) ? { kind: "integer" } : { kind: "number" };
  if (value instanceof Date) return { kind: "dateTime" };
  if (Array.isArray(value)) {
    const first = value.find((v) => v !== null && v !== undefined);
    if (first === undefined) return { kind: "list", of: { kind: "string" } };
    return { kind: "list", of: inferType(first) };
  }
  if (isComponent(value)) return { kind: "component" };
  if (typeof value === "function") return { kind: "component" };
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) return { kind: "map" };
    return { kind: "class", cls: (value as object).constructor as Ctor };
  }
  return { kind: "unknown" };
}

const prototypes = new WeakMap<Function, object | null>();

/** A fresh instance of a class, built once for introspection (null when it cannot be built). */
export function prototypeInstance(cls: Function): Record<string, unknown> | null {
  if (prototypes.has(cls)) return prototypes.get(cls) as Record<string, unknown> | null;
  let instance: object | null = null;
  try {
    instance = new (cls as new () => object)();
  } catch {
    instance = null;
  }
  prototypes.set(cls, instance);
  return instance as Record<string, unknown> | null;
}

const fieldCache = new WeakMap<Function, FieldInfo[]>();

/** The user fields of a class, in declaration order, each with its markers and type. */
export function viewFields(cls: Function): FieldInfo[] {
  const cached = fieldCache.get(cls);
  if (cached) return cached;
  const meta = metaOf(cls);
  const sample = prototypeInstance(cls) ?? {};
  const names: string[] = [];
  for (const k of Object.keys(sample)) {
    if (typeof sample[k] === "function" && !meta.fields.get(k)) continue;
    names.push(k);
  }
  for (const k of meta.fields.keys()) if (!names.includes(k)) names.push(k);
  const out: FieldInfo[] = [];
  for (const name of names) {
    if (name.startsWith("_") || isFrameworkField(cls, name)) continue;
    const markers = meta.fields.get(name)?.markers ?? {};
    if (markers["ignored"]) continue;
    const type = typeFromDeclaration(markers["type"]) ?? inferType(sample[name]);
    out.push(new FieldInfo(name, type, markers, cls));
  }
  fieldCache.set(cls, out);
  return out;
}

export interface MethodInfo {
  name: string;
  markers: Markers;
  fn: (...args: unknown[]) => unknown;
  /** The view class the method was read from. */
  owner?: Function;
}

/** The methods carrying `marker`, in declaration order (a subclass override wins). */
export function methodsWith(cls: Function, marker: string): MethodInfo[] {
  const meta = metaOf(cls);
  const out: MethodInfo[] = [];
  for (const [name, m] of meta.methods) {
    if (m.markers[marker] === undefined) continue;
    const fn = (cls as unknown as { prototype: Record<string, unknown> }).prototype[name];
    if (typeof fn !== "function") continue;
    out.push({ name, markers: m.markers, fn: fn as (...args: unknown[]) => unknown, owner: cls });
  }
  return out;
}

export function methodMarkers(cls: Function, name: string): Markers | undefined {
  return metaOf(cls).methods.get(name)?.markers;
}
