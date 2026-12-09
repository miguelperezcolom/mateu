// Field values on the wire and back: dates ISO, enums by NAME, numbers and booleans as JSON —
// the same conventions as the other servers (Java's state serialisation, Python's _field_value).
import { enumName, enumValue, type FieldType } from "./reflection.js";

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
      return enumValue(type.enum, raw) ?? null;
    case "date":
    case "dateTime":
    case "time":
      if (raw === "") return null;
      if (current instanceof Date && typeof raw === "string") {
        const d = new Date(type.kind === "date" ? `${raw}T00:00:00` : raw);
        return Number.isNaN(d.getTime()) ? current : d;
      }
      return raw;
    case "list":
      if (!Array.isArray(raw)) {
        if (typeof raw === "string" && type.of.kind !== "class") {
          return raw.split(",").filter(Boolean).map((v) => fromWire(type.of, v));
        }
        return current;
      }
      if (type.of.kind === "class") return current;
      return raw.map((v) => fromWire(type.of, v));
    default:
      return raw;
  }
}
