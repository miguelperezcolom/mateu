// Field values on the wire and back: dates ISO, enums by NAME, numbers and booleans as JSON —
// the same conventions as the other servers (Java's state serialisation, Python's _field_value).
import { enumName, enumValue, type FieldInfo, type FieldType } from "./reflection.js";

function pad(n: number, w = 2): string {
  return String(n).padStart(w, "0");
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isoDateTime(d: Date): string {
  return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** A value as the wire carries it, given the field's type. */
export function toWire(type: FieldType | undefined, value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (type?.kind === "enum") return enumName(type.enum, value) ?? null;
  if (value instanceof Date) {
    if (type?.kind === "date") return isoDate(value);
    if (type?.kind === "time") return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
    return isoDateTime(value);
  }
  if (Array.isArray(value)) {
    const of = type?.kind === "list" ? type.of : undefined;
    return value.map((v) => toWire(of, v));
  }
  if (typeof value === "bigint") return Number(value);
  return value;
}

/** A row cell (a listing, a grid): dates as their DATE — a field DECLARED `@dateTime` whole —,
 *  enums by name, scalars as they are. */
export function rowCell(type: FieldType | undefined, value: unknown, declaredDateTime = false): unknown {
  if (value === undefined || value === null) return null;
  if (type?.kind === "enum") return enumName(type.enum, value) ?? null;
  if (value instanceof Date) return declaredDateTime ? isoDateTime(value) : isoDate(value);
  return value;
}

/**
 * A key figure's value on the wire: a date, a time and an amount of money travel as plain text with
 * their type, so the client writes them in the UI's locale; anything else as its text. A Date reads
 * as in a listing's cell: whole when its field is declared `@dateTime`, else its day.
 */
export function keyFigure(value: unknown, f?: Pick<FieldInfo, "type" | "has" | "marker">): { text: string; dataType?: string } {
  if (value === undefined || value === null) return { text: "" };
  if (value instanceof Date) {
    if (f?.type?.kind === "time") return { text: String(toWire(f.type, value)), dataType: "time" };
    const whole = f ? f.marker("type") === "dateTime" : value.getHours() + value.getMinutes() > 0;
    return whole ? { text: isoDateTime(value), dataType: "dateTime" } : { text: isoDate(value), dataType: "date" };
  }
  return f?.has("money") ? { text: String(value), dataType: "money" } : { text: String(f ? toWire(f.type, value) : value) };
}

/**
 * The Date a wire text names, in local time like the values written (isoDate / isoDateTime):
 * a date at its midnight, a date-time as it reads, a time on the day the field held (else
 * 1970-01-01). Undefined for a text that names none.
 */
function temporal(kind: "date" | "dateTime" | "time", raw: string, held: Date | undefined): Date | undefined {
  let d: Date;
  if (kind === "time") {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(raw);
    if (!m || +m[1]! > 23 || +m[2]! > 59 || +(m[3] ?? 0) > 59) return undefined;
    d = held ? new Date(held.getTime()) : new Date(1970, 0, 1);
    d.setHours(+m[1]!, +m[2]!, +(m[3] ?? 0), 0);
  } else if (kind === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (!m) return undefined;
    d = new Date(+m[1]!, +m[2]! - 1, +m[3]!);
    // 2026-02-31 is no date (the Date constructor would roll it over into March)
    if (d.getMonth() !== +m[2]! - 1 || d.getDate() !== +m[3]!) return undefined;
  } else d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** A value the client sent, converted to the field's type. */
export function fromWire(type: FieldType, raw: unknown, current?: unknown): unknown {
  if (raw === undefined) return current;
  if (raw === null) return null;
  switch (type.kind) {
    case "string":
      return typeof raw === "string" ? raw : String(raw);
    case "integer": {
      if (raw === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.trunc(n) : current;
    }
    case "number": {
      if (raw === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : current;
    }
    case "bool":
      return raw === true || raw === "true";
    case "enum":
      return enumValue(type.enum, raw, current) ?? null;
    case "date":
    case "dateTime":
    case "time":
      if (raw === "") return null;
      if (raw instanceof Date) return raw;
      // a field that holds its date as TEXT (`@date() day = "2026-03-10"`) keeps the wire's text
      if (typeof current === "string" || typeof raw !== "string") return raw;
      // …any other is a Date, whether it held one or nothing yet (`@date() day: Date | null = null`
      // used to be handed the wire's string, and a `@time()` holding a Date never took a value)
      return temporal(type.kind, raw.trim(), current instanceof Date ? current : undefined) ?? current;
    case "list":
      if (!Array.isArray(raw)) {
        if (typeof raw === "string" && type.of.kind !== "class") {
          return raw.split(",").filter(Boolean).map((v) => fromWire(type.of, v, Array.isArray(current) ? current[0] : undefined));
        }
        return current;
      }
      if (type.of.kind === "class") return current;
      return raw.map((v) => fromWire(type.of, v, Array.isArray(current) ? current[0] : undefined));
    default:
      return raw;
  }
}
