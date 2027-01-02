// The guided CSV import wizard — the TypeScript port of Python's mateu_ui.core.importwizard (Java's
// ImportWizard<Row>). Upload (or paste) a CSV, map its columns onto the row class's fields
// (auto-mapped by name similarity, adjustable in an inline-editable grid whose target-field cell is
// a select fed by the wizard's `options()`), review a validation report (conversion failures and
// the row class's declared constraints, per line), then import the valid rows through `importRows`.
// Steps: 1 upload → 2 mapping → 3 validation → 4 result.
import { Message } from "./messages.js";
import { label, listOf, plainText, readOnly, step, stereotype, type, wizardCompletionAction } from "./decorators.js";
import { marker, type Ctor } from "./meta.js";
import { Wizard } from "./wizard.js";
import { enumMembers, enumValue, viewFields, type FieldInfo, type FieldType } from "../core/reflection.js";
import { fieldViolations } from "../core/validation.js";

/** One row of the mapping grid: a CSV column, a sample value and the field it pours into. */
export class ColumnMapping {
  @readOnly() @label("CSV column") @type("string") csvColumn: string | null = null;
  @readOnly() @label("Sample") @type("string") sample: string | null = null;
  @label("Target field") @type("string") targetField: string | null = null;

  constructor(csvColumn: string | null = null, sample: string | null = null, targetField: string | null = null) {
    this.csvColumn = csvColumn;
    this.sample = sample;
    this.targetField = targetField;
  }
}

/** One problem found validating a CSV data row. */
export class RowIssue {
  @label("Line") line = 0;
  @label("Column") @type("string") column: string | null = null;
  @label("Value") @type("string") value: string | null = null;
  @label("Problem") @type("string") problem: string | null = null;

  constructor(line = 0, column: string | null = null, value: string | null = null, problem: string | null = null) {
    this.line = line;
    this.column = column;
    this.value = value;
    this.problem = problem;
  }
}

/**
 * Extend it, route it with `@ui`, name the row class and implement `importRows`:
 *
 *   @ui("/product-import") class ProductImport extends ImportWizard<Product> {
 *     rowClass() { return Product; }
 *     importRows(rows: Product[]) { for (const p of rows) repository.save(p); }
 *   }
 */
export abstract class ImportWizard<Row extends object = object> extends Wizard {
  @step(1) @marker({ fileUpload: { accept: ".csv", storage: "inline" } }) @label("CSV file") @type("string") file: string | null = null;
  @step(1) @stereotype("textarea") @label("...or paste the CSV") @type("string") pasted: string | null = null;
  @step(2) @listOf(ColumnMapping) @marker({ inlineEditing: true }) @label("Column mapping") mappings: ColumnMapping[] = [];
  @step(3) @plainText() @label("Valid rows") validRows = 0;
  @step(3) @plainText() @label("Rows with problems") invalidRows = 0;
  @step(3) @readOnly() @listOf(RowIssue) @label("Issues") issues: RowIssue[] = [];
  @step(4) @plainText() @label("Imported") imported = 0;
  @step(4) @plainText() @label("Skipped") skipped = 0;

  /** The class each CSV data row hydrates into. */
  abstract rowClass(): Ctor<Row>;
  /** Receives the valid typed rows when the user confirms the import. */
  abstract importRows(rows: Row[]): void | Promise<void>;

  override complete(): Message {
    return new Message(`Imported ${this.imported} rows (${this.skipped} skipped)`);
  }

  /** The completion action: imports exactly the valid rows; the result step shows the counts. */
  @wizardCompletionAction("Import")
  async doImport(): Promise<Message> {
    const [valid, , invalidCount] = this.assemble();
    await this.importRows(valid);
    this.imported = valid.length;
    this.skipped = invalidCount;
    return this.complete();
  }

  override onNext(from: number, to: number): void {
    if (from === 1 && to === 2) this.populateMappings();
    if (from === 2 && to === 3) {
      const [valid, issues, invalidCount] = this.assemble();
      this.validRows = valid.length;
      this.invalidRows = invalidCount;
      this.issues = issues;
    }
  }

  /** The target-field select: "— skip —" plus the row class's assignable field names. */
  options(fieldName: string): { value: string; label: string }[] {
    if (fieldName !== "targetField") return [];
    return [{ value: "", label: "— skip —" }, ...assignableFields(this.rowClass()).map((f) => ({ value: f.name, label: f.name }))];
  }

  private populateMappings(): void {
    this.mappings = [];
    const records = parseCsv(this.content());
    if (!records.length) return;
    const header = records[0]!;
    const sample = records[1] ?? [];
    const targets = assignableFields(this.rowClass()).map((f) => f.name);
    header.forEach((column, i) => this.mappings.push(new ColumnMapping(column, sample[i] ?? "", autoMap(column, targets))));
  }

  private assemble(): [Row[], RowIssue[], number] {
    const rowClass = this.rowClass();
    const valid: Row[] = [];
    const issues: RowIssue[] = [];
    let invalidCount = 0;
    const records = parseCsv(this.content());
    const mappings = [...(this.mappings ?? [])];
    if (records.length < 2 || !mappings.length) return [valid, issues, invalidCount];
    const header = records[0]!;
    const fields = new Map(assignableFields(rowClass).map((f) => [f.name, f]));
    for (let r = 1; r < records.length; r++) {
      const line = r + 1; // 1-based, counting the header line
      const record = records[r]!;
      const rowIssues: RowIssue[] = [];
      const row = new (rowClass as unknown as new () => object)() as Record<string, unknown>;
      for (const mapping of mappings) {
        const target = mapping.targetField;
        if (!target || !target.trim()) continue;
        const index = mapping.csvColumn === null ? -1 : header.indexOf(mapping.csvColumn);
        if (index < 0 || index >= record.length) continue;
        const raw = record[index]!;
        if (!raw.trim()) continue; // the field keeps its default; requiredness → the constraint pass
        const f = fields.get(target);
        if (!f) {
          rowIssues.push(new RowIssue(line, mapping.csvColumn, target, "Unknown target field"));
          continue;
        }
        try {
          row[f.name] = coerce(f.type, raw.trim(), row[f.name]);
        } catch {
          rowIssues.push(new RowIssue(line, mapping.csvColumn, raw, "Cannot convert to " + typeLabel(f.type)));
        }
      }
      rowIssues.push(...constraintIssues(rowClass, row, line, mappings));
      if (!rowIssues.length) valid.push(row as Row);
      else {
        invalidCount++;
        issues.push(...rowIssues);
      }
    }
    return [valid, issues, invalidCount];
  }

  /** The CSV text: the uploaded file (a data URI) when present, else the pasted text. */
  private content(): string {
    if (this.file && this.file.trim()) return decodeDataUri(this.file);
    return this.pasted ?? "";
  }
}

function autoMap(column: string, targets: string[]): string {
  const normalized = column.trim().toLowerCase();
  for (const t of targets) if (t.toLowerCase() === normalized) return t;
  for (const t of targets) {
    const name = t.toLowerCase();
    if (normalized && (name.includes(normalized) || normalized.includes(name))) return t;
  }
  return "";
}

const COERCIBLE = ["string", "integer", "number", "bool", "date", "dateTime", "enum"];

function assignableFields(rowClass: Function): FieldInfo[] {
  return viewFields(rowClass).filter((f) => COERCIBLE.includes(f.type.kind));
}

function typeLabel(t: FieldType): string {
  return { string: "String", integer: "Integer", number: "Number", bool: "Boolean", date: "Date", dateTime: "DateTime", enum: "Enum" }[t.kind as string] ?? t.kind;
}

/** A CSV cell into the field's type; throws on an unconvertible value. */
function coerce(t: FieldType, raw: string, current?: unknown): unknown {
  switch (t.kind) {
    case "string":
      return raw;
    case "bool": {
      const lowered = raw.toLowerCase();
      if (["true", "1", "yes"].includes(lowered)) return true;
      if (["false", "0", "no"].includes(lowered)) return false;
      throw new Error(raw);
    }
    case "integer":
      if (!/^[+-]?\d+$/.test(raw)) throw new Error(raw);
      return Number(raw);
    case "number": {
      const n = Number(raw);
      if (Number.isNaN(n)) throw new Error(raw);
      return n;
    }
    case "date":
    case "dateTime": {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) throw new Error(raw);
      return d;
    }
    case "enum": {
      const member = enumMembers(t.enum).find((m) => m.name === raw || String(m.value) === raw);
      if (!member) throw new Error(raw);
      return enumValue(t.enum, member.name, current);
    }
    default:
      throw new Error(raw);
  }
}

/** The row's declared constraints (required, min/max/length/pattern), as Python's _validate_required. */
function constraintIssues(rowClass: Function, row: Record<string, unknown>, line: number, mappings: ColumnMapping[]): RowIssue[] {
  const issues: RowIssue[] = [];
  for (const f of assignableFields(rowClass)) {
    const value = row[f.name];
    const problems = fieldViolations(f, value);
    if (!problems.length) continue;
    const column = mappings.find((m) => m.targetField === f.name)?.csvColumn ?? f.name;
    const shown = value === null || value === undefined ? "" : String(value);
    for (const problem of problems) {
      issues.push(problem === "Cannot be empty" ? new RowIssue(line, column, "", "Must not be empty") : new RowIssue(line, column, shown, problem));
    }
  }
  return issues;
}

function decodeDataUri(value: string): string {
  if (!value.startsWith("data:")) return value;
  const comma = value.indexOf(",");
  if (comma < 0) return "";
  const meta = value.slice(0, comma);
  const payload = value.slice(comma + 1);
  if (meta.includes(";base64")) {
    try {
      return Buffer.from(payload, "base64").toString("utf-8");
    } catch {
      return "";
    }
  }
  try {
    return decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

/**
 * A minimal RFC-4180-ish CSV parser: quoted fields may embed the separator, doubled quotes and
 * newlines; rows end at \n, \r\n or \r; `,` or `;` (detected on the first line); blank lines dropped.
 */
export function parseCsv(content: string | null | undefined): string[][] {
  if (!content || !content.trim()) return [];
  const separator = detectSeparator(content);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;
  while (i < content.length) {
    const c = content[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cell += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === separator) {
      row.push(cell);
      cell = "";
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
      if (c === "\r" && content[i + 1] === "\n") i++;
      i++;
      continue;
    }
    cell += c;
    i++;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((x) => x.trim()));
}

/** `;` when it outnumbers `,` (outside quotes) on the first line, else `,`. */
export function detectSeparator(content: string): string {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const c of content) {
    if (c === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (c === "\r" || c === "\n") break;
      if (c === ",") commas++;
      if (c === ";") semicolons++;
    }
  }
  return semicolons > commas ? ";" : ",";
}
