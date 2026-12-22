// Declared constraints, both legs: the client-side `validations` a form carries and the server-side
// re-check. Conditions and messages are Java's ValidationMapper / ConstraintValidationMapper, char
// for char, so the same declaration produces the same wire on every server.
import type { Json } from "../dtos/build.js";
import type { AccessGate } from "../uidl/decorators.js";
import { classMarker } from "../uidl/meta.js";
import type { Mapper } from "./mapper/mapper.js";
import { isTechnicalId } from "./mapper/mapper.js";
import { humanize } from "./naming.js";
import { viewFields, type FieldInfo } from "./reflection.js";
import { currentRequest } from "./request.js";
import { editedInPlace } from "./rowEditing.js";
import { overrideOf } from "./fieldRules.js";

export const OPEN_LENGTH = 2147483647;
export const VALIDATION_TITLE = "There are validation errors";

function num(value: number): string {
  return String(value);
}

export function requiredCondition(ref: string): string {
  return `${ref} != null && ${ref} !== '' && (${ref}.length === undefined || ${ref}.length > 0)`;
}

/**
 * Whether the field is required: a field rule by scope (core/fieldRules.ts) wins over `@required`,
 * both ways. Only the top-level fields of a form are overridden (`cls` undefined = none).
 */
export function isRequired(f: FieldInfo, cls?: Function): boolean {
  const override = cls ? overrideOf(cls, f.name)?.required : undefined;
  return override !== null && override !== undefined ? override : f.has("required");
}

export function fieldConstraints(f: FieldInfo, prefix = "", required = f.has("required")): [string, string][] {
  const fid = prefix + f.name;
  const ref = `state['${fid}']`;
  const out: [string, string][] = [];
  const size = f.marker<{ min?: number; max?: number; message?: string }>("length");
  if (size) {
    const min = size.min ?? 0;
    const upper = size.max ?? OPEN_LENGTH;
    const def = `Size must be between ${min} and ${upper}`;
    const sized = `${ref} == null || ${ref} === '' || ${ref}.length === undefined || ${ref}.length`;
    if (min > 0) out.push([`${sized} >= ${min}`, size.message || def]);
    if (size.max !== undefined && size.max < OPEN_LENGTH) out.push([`${sized} <= ${size.max}`, size.message || def]);
  }
  const absent = `${ref} == null || ${ref} === ''`;
  const low = f.marker<{ value: number; message?: string }>("min");
  if (low) out.push([`${absent} || ${ref} >= ${num(low.value)}`, low.message || `Must be at least ${num(low.value)}`]);
  const high = f.marker<{ value: number; message?: string }>("max");
  if (high) out.push([`${absent} || ${ref} <= ${num(high.value)}`, high.message || `Must be at most ${num(high.value)}`]);
  const pattern = f.marker<{ regexp: string; message?: string }>("pattern");
  if (pattern) out.push([`${absent} || /${pattern.regexp}/.test(${ref})`, pattern.message || "Invalid format"]);
  const ml = f.marker<{ languages?: string[] }>("multilingual");
  if (required && ml) {
    const main = (ml.languages ?? ["en"])[0]!.replace(/'/g, "");
    const text = `${ref}['${main}']`;
    out.push([`${ref} != null && ${text} != null && /\\S/.test(${text})`, "Cannot be empty"]);
  } else if (required) out.push([requiredCondition(ref), "Cannot be empty"]);
  return out;
}

/**
 * Whether the user can EDIT the field (only those carry their constraints). A field rule by scope
 * (`overrides`: the top-level fields of the form) locks it, or lifts its `@readOnly` — never
 * `@plainText`, the technical id, the view's lock or an access gate.
 */
export function editable(mapper: Mapper, cls: Function, f: FieldInfo, overrides = true): boolean {
  const override = overrides ? overrideOf(cls, f.name)?.readOnly : undefined;
  if (override === true) return false;
  if ((f.has("readOnly") && override !== false) || f.has("plainText")) return false;
  if (currentRequest().crudMode === "edit" && isTechnicalId(f)) return false;
  if (classMarker<boolean>(cls, "readOnly") || classMarker<boolean>(cls, "plainText")) return false;
  return (
    mapper.authorized(f.marker<AccessGate>("readOnlyUnless")) &&
    mapper.authorized(classMarker<AccessGate>(cls, "readOnlyUnless")) &&
    mapper.authorized(f.marker<AccessGate>("disabledUnless"))
  );
}

export function validatedFields(mapper: Mapper, cls: Function, readOnly = false, fields?: FieldInfo[], overrides = true): FieldInfo[] {
  if (readOnly) return [];
  return (fields ?? viewFields(cls)).filter(
    (f) => mapper.visible(f) && !(overrides && overrideOf(cls, f.name)?.visible === false) && editable(mapper, cls, f, overrides),
  );
}

interface ValidationSupplier {
  validations(): { condition: string; fieldId?: string; message: string }[];
}

export function clientValidations(mapper: Mapper, cls: Function, instance: object, readOnly = false, fields?: FieldInfo[]): Json[] {
  const supplier = instance as Partial<ValidationSupplier>;
  if (typeof supplier.validations === "function") {
    return supplier.validations().map((v) => ({ condition: v.condition, fieldId: v.fieldId, message: v.message }));
  }
  const out: Json[] = [];
  add(mapper, cls, instance, readOnly, fields, "", out, 0);
  for (const v of classMarker<{ condition: string; fieldId?: string; message: string }[]>(cls, "validations") ?? []) {
    out.push({ condition: v.condition, fieldId: v.fieldId, message: mapper.T(v.message) });
  }
  return out;
}

function add(mapper: Mapper, cls: Function, instance: object, readOnly: boolean, fields: FieldInfo[] | undefined, prefix: string, out: Json[], depth: number): void {
  // the field rules by scope apply to the top-level fields of the form only
  const top = depth === 0;
  for (const f of validatedFields(mapper, cls, readOnly, fields, top)) {
    if (f.has("inline") && f.type.kind === "class") {
      const nested = ((instance as Json)[f.name] as object | null) ?? safeNew(f.type.cls);
      if (nested && depth < 8 && typeof (nested as Partial<ValidationSupplier>).validations !== "function") {
        add(mapper, nested.constructor as Function, nested, false, undefined, prefix + f.name + "-", out, depth + 1);
      }
      continue;
    }
    // an override-visible field's constraints are no longer relaxed by its @hidden("expr")
    const hidden = top && overrideOf(cls, f.name)?.visible === true ? undefined : f.marker("hidden");
    for (let [condition, message] of fieldConstraints(f, prefix, isRequired(f, top ? cls : undefined))) {
      if (typeof hidden === "string" && hidden) condition = `(${hidden}) || (${condition})`;
      out.push({ condition, fieldId: prefix + f.name, message: mapper.T(message) });
    }
  }
}

function safeNew(cls: Function): object | null {
  try {
    return new (cls as new () => object)();
  } catch {
    return null;
  }
}

function isBlank(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date) && Object.keys(value).length === 0 && Object.getPrototypeOf(value) === Object.prototype)
  );
}

/** The messages of the constraints `value` breaks (server-side leg). */
export function fieldViolations(f: FieldInfo, value: unknown, required = f.has("required")): string[] {
  const problems: string[] = [];
  const ml = f.marker<{ languages?: string[] }>("multilingual");
  if (ml) {
    const text = value && typeof value === "object" ? (value as Json)[(ml.languages ?? ["en"])[0]!] : undefined;
    return required && (text === null || text === undefined || String(text).trim() === "") ? ["Cannot be empty"] : [];
  }
  if (required && isBlank(value)) return ["Cannot be empty"];
  if (isBlank(value)) return problems;
  const size = f.marker<{ min?: number; max?: number; message?: string }>("length");
  if (size && (typeof value === "string" || Array.isArray(value))) {
    const n = value.length;
    if (n < (size.min ?? 0) || (size.max !== undefined && n > size.max)) {
      problems.push(size.message || `Size must be between ${size.min ?? 0} and ${size.max ?? OPEN_LENGTH}`);
    }
  }
  const numeric = typeof value === "number";
  const low = f.marker<{ value: number; message?: string }>("min");
  if (low && numeric && (value as number) < low.value) problems.push(low.message || `Must be at least ${num(low.value)}`);
  const high = f.marker<{ value: number; message?: string }>("max");
  if (high && numeric && (value as number) > high.value) problems.push(high.message || `Must be at most ${num(high.value)}`);
  const pattern = f.marker<{ regexp: string; message?: string }>("pattern");
  if (pattern && typeof value === "string" && !new RegExp(pattern.regexp).test(value)) problems.push(pattern.message || "Invalid format");
  return problems;
}

/** `(label, message)` for every constraint `entity` breaks. */
export function violations(entity: object, cls: Function, fields?: FieldInfo[]): [string, string][] {
  const out: [string, string][] = [];
  for (const f of fields ?? viewFields(cls)) {
    const label = f.marker<string>("label") ?? humanize(f.name);
    for (const m of fieldViolations(f, (entity as Json)[f.name], isRequired(f, cls))) out.push([label, m]);
  }
  return out;
}

/** `"<label>: <message>"` for every constraint the hydrated view breaks (the fields the client checks). */
/** The fields of a grid row edited in place (rowEditing) the user can fill in. */
function rowCells(mapper: Mapper, rowType: Function): FieldInfo[] {
  return validatedFields(mapper, rowType, false, undefined, false).filter((f) => f.marker("hidden") === undefined && !f.has("hiddenInList"));
}

/** The constraints of a row edited in place, one per cell the user can fill in: `fieldId` is the
 *  column, `state` in the condition is the row. */
export function rowValidations(mapper: Mapper, rowType: Function): Json[] {
  return rowCells(mapper, rowType).flatMap((f) =>
    fieldConstraints(f).map(([condition, message]) => ({ condition, fieldId: f.name, message: mapper.T(message) })),
  );
}

/** "Lines 2 · Concept: Cannot be empty" for every broken cell of a grid edited in place: its rows are
 *  the form's input (a row with a form of its own is checked when that form is sent). */
export function rowViolations(mapper: Mapper, f: FieldInfo, rows: unknown): string[] {
  if (!Array.isArray(rows) || !editedInPlace(mapper, f)) return [];
  const label = (x: FieldInfo) => x.marker<string>("label") ?? humanize(x.name);
  const cells = rowCells(mapper, mapper.gridRowType(f)!);
  return rows.flatMap((row, i) =>
    cells.flatMap((c) => fieldViolations(c, (row as Json | null)?.[c.name]).map((m) => `${label(f)} ${i + 1} · ${label(c)}: ${mapper.T(m)}`)),
  );
}

export function formViolations(mapper: Mapper, cls: Function, instance: object, depth = 0): string[] {
  if (typeof (instance as Partial<ValidationSupplier>).validations === "function") return [];
  const out: string[] = [];
  // the field rules by scope apply to the top-level fields of the form only
  const top = depth === 0;
  for (const f of validatedFields(mapper, cls, false, undefined, top)) {
    const hidden = f.marker("hidden");
    if (typeof hidden === "string" && hidden && !(top && overrideOf(cls, f.name)?.visible === true)) continue;
    if (f.has("inline") && f.type.kind === "class") {
      const nested = (instance as Json)[f.name] as object | null;
      if (nested && depth < 8) out.push(...formViolations(mapper, nested.constructor as Function, nested, depth + 1));
      continue;
    }
    const label = f.marker<string>("label") ?? humanize(f.name);
    for (const m of fieldViolations(f, (instance as Json)[f.name], isRequired(f, top ? cls : undefined))) out.push(`${label}: ${mapper.T(m)}`);
    out.push(...rowViolations(mapper, f, (instance as Json)[f.name]));
  }
  return out;
}

export function describeViolations(broken: string[]): string {
  return broken.map((b) => `• ${b}`).join("\n");
}
