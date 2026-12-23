// What of an audit trail its reader may see: an entry about a field they may not see is left out whole, before
// the page, the groups and the totals are made of the rest. The other backends do the same.
import type { AuditEntry, AuditFilters } from "../uidl/auditTrail.js";
import { ListingData, type Awaitable, type Pageable } from "../uidl/crud.js";
import { mayReadField, unreadable } from "./fieldAccess.js";
import { camelCase } from "./naming.js";
import { viewFields, type FieldInfo, type FieldType } from "./reflection.js";
import { currentRequest } from "./request.js";

/** How many entries are asked for at a time, and at most (and in how many calls), of a trail the application pages. */
const STEP = 500;
const MOST = 10_000;
const CALLS = 200;
const DEEPEST = 5;

const SEPARATORS = /[^\p{L}\p{N}\p{M}]+/gu;

const raw = (name: string): string => name.replace(/\s+/g, " ").trim().toLowerCase();

/** A name as it is compared: its letters and digits, without case. */
const plain = (name: string): string => name.replace(SEPARATORS, "").toLowerCase();

/** A field of the records of a trail: what it is called, and the fields inside it. */
interface Field {
  names: Set<string>;
  hidden: boolean;
  within: Field[];
}

/** The fields of the records of a trail, and which of them the caller may not see. */
export class KeptFields {
  readonly fields: Field[] = [];
  /** What the hidden ones and the others are called, as written. */
  readonly hidden = new Set<string>();
  readonly shown = new Set<string>();
  any = false;
  private readonly said = new Map<string, boolean>();

  /** Whether what an entry says it is about is a field the caller may not see, or is inside one. */
  hold(name: string | null | undefined): boolean {
    if (!name) return false;
    const text = String(name);
    if (!this.said.has(text)) this.said.set(text, this.aboutHidden(text));
    return this.said.get(text)!;
  }

  /** The text is read as a path through the fields. A position or a key in a list, or something before the first
   *  name, may be skipped: the reading that skips least says what it is about. Of two that skip the same, a whole
   *  name goes before the start of one, and a hidden one before another. */
  private aboutHidden(text: string): boolean {
    const written = raw(text);
    if (this.hidden.has(written)) return true;
    if (this.shown.has(written)) return false;
    const cuts = new Set<number>();
    const starts = new Set<number>([0]);
    let name = "";
    let last = 0;
    for (const m of text.matchAll(SEPARATORS)) {
      name += text.slice(last, m.index).toLowerCase();
      last = m.index + m[0].length;
      const mark = m[0].replace(/[\s_]/g, "");
      if (!mark) continue;
      cuts.add(name.length);
      if (mark !== "-" || m[0].length > 1) starts.add(name.length);
    }
    name += text.slice(last).toLowerCase();
    let best: [skipped: number, kind: number] | undefined;
    const reading = (skipped: number, kind: number): void => {
      if (!best || skipped < best[0] || (skipped === best[0] && kind < best[1])) best = [skipped, kind];
    };
    const been = new Map<Field[], Map<number, number>>();
    const read = (fields: Field[], at: number, skipped: number): void => {
      const here = been.get(fields) ?? new Map<number, number>();
      been.set(fields, here);
      if ((here.get(at) ?? Infinity) <= skipped) return;
      here.set(at, skipped);
      for (const field of fields) {
        for (const called of field.names) {
          if (!name.startsWith(called, at)) continue;
          const to = at + called.length;
          if (to === name.length) {
            reading(skipped, field.hidden ? 0 : 1);
            continue;
          }
          if (field.hidden && cuts.has(to)) reading(skipped, 2);
          if (!field.within.length) continue;
          const digits = to + /^\p{Nd}*/u.exec(name.slice(to))![0].length;
          const after = new Set([to, digits, ...(cuts.has(to) ? [...cuts].filter((cut) => cut > to) : [])]);
          for (const goOn of after) read(field.within, goOn, skipped + goOn - to);
        }
      }
    };
    for (const start of starts) if (start < name.length) read(this.fields, start, start);
    return best !== undefined && best[1] !== 1;
  }
}

function classOf(type: FieldType): Function | undefined {
  if (type.kind === "class") return type.cls;
  return type.kind === "list" ? classOf(type.of) : undefined;
}

/** The fields of `classes` with their names (id and label), and which the caller may not see. A hidden field inside
 *  another counts by its name alone too, unless one they may see has it. */
export function fieldsKeptFrom(classes: Function[], labelsOf: (f: FieldInfo) => (string | undefined)[]): KeptFields {
  const out = new KeptFields();
  const inner: [Field, string[]][] = [];
  const seen = new Set<string>();
  const noted = new Set(classes.flatMap((cls) => [...unreadable(cls), ...(currentRequest().hiddenOf?.get(cls) ?? [])]).map(plain).filter(Boolean));
  for (const name of noted) out.fields.push({ names: new Set([name]), hidden: true, within: [] });
  const walk = (cls: Function, into: Field[], path: string, hidden: boolean, above: Function[]): void => {
    for (const f of viewFields(cls)) {
      const at = path + camelCase(f.name);
      const not = hidden || !mayReadField(f) || noted.has(plain(at));
      const texts = [f.name, ...labelsOf(f)].filter((n): n is string => !!n);
      const field: Field = { names: new Set(texts.map(plain).filter(Boolean)), hidden: not, within: [] };
      into.push(field);
      if (not) out.any = true;
      if (not && path) inner.push([field, texts]);
      else if (not) for (const text of texts) out.hidden.add(raw(text));
      else if (!path) {
        for (const name of field.names) seen.add(name);
        for (const text of texts) out.shown.add(raw(text));
      }
      const nested = classOf(f.type);
      if (nested && above.length <= DEEPEST && !above.includes(nested)) walk(nested, field.within, `${at}-`, not, [...above, nested]);
    }
  };
  for (const cls of classes) walk(cls, out.fields, "", false, [cls]);
  for (const [field, texts] of inner) {
    out.fields.push({ names: new Set([...field.names].filter((name) => !seen.has(name))), hidden: true, within: field.within });
    for (const text of texts) if (!out.shown.has(raw(text))) out.hidden.add(raw(text));
  }
  if (noted.size) out.any = true;
  return out;
}

const same = (a: AuditEntry[], b: AuditEntry[]): boolean => a.length === b.length && a.every((entry, i) => JSON.stringify(entry) === JSON.stringify(b[i]));

type Read = (searchText: string, filters: AuditFilters, pageable: Pageable) => Awaitable<AuditEntry[] | ListingData<AuditEntry>>;

/** `read`, for a caller some fields are kept from. A trail the application pages is read from its start and paged
 *  here: its own total and pages count entries whose existence is not this caller's to know. */
export async function visibleTrail(read: Read, kept: KeptFields, searchText: string, filters: AuditFilters, pageable: Pageable, warn: (text: string) => void): Promise<AuditEntry[] | ListingData<AuditEntry>> {
  if (!kept.any) return read(searchText, filters, pageable);
  const visible = (rows: AuditEntry[]) => rows.filter((entry) => !kept.hold(entry.field));
  const all: AuditEntry[] = [];
  let before: AuditEntry[] = [];
  let step = STEP;
  let total = 0;
  for (let page = 0; ; page++) {
    const found = await read(searchText, filters, { ...pageable, page, size: step });
    if (!(found instanceof ListingData)) return visible([...(found ?? [])]);
    if (found.totalElements === undefined) return new ListingData(visible(found.rows));
    total = found.totalElements;
    // one that answers the same whatever the page has said it all
    if (!found.rows.length || same(found.rows, before)) break;
    all.push(...found.rows);
    before = found.rows;
    // its total is not to be trusted while it answers full pages, or more than it says
    if (found.rows.length < step && all.length === total) break;
    // it answers no more than these at a time: the next ones start after them
    if (page === 0 && found.rows.length < step) step = found.rows.length;
    if (all.length >= MOST || page + 1 >= CALLS) {
      warn(`the history was read up to its entry ${all.length}: a caller who may not see every field gets none after it`);
      total = 0;
      break;
    }
  }
  if (all.length < total) warn(`the history answered ${all.length} entries of the ${total} it says it has`);
  const mine = visible(all);
  const size = pageable.size > 0 ? pageable.size : Math.max(mine.length, 1);
  const from = Math.max(pageable.page, 0) * size;
  return new ListingData(mine.slice(from, from + size), mine.length, size);
}
