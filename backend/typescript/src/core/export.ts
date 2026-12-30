// Which exporter writes each format, and the built-in CSV writer (Java's ListingExporters and
// DefaultCsvExporter).
import { ListingExporter, type ExportedFile, type ExportFormat, type ListingExport } from "../uidl/export.js";

/** Action id → what it means, in the toolbar's order. */
export const EXPORTS: Record<string, { format: ExportFormat; label: string; hook: "csvExportable" | "excelExportable" | "pdfExportable"; filename: string; mediaType: string }> = {
  "export-csv": { format: "csv", label: "Export CSV", hook: "csvExportable", filename: "export.csv", mediaType: "text/csv" },
  "export-excel": { format: "excel", label: "Export Excel", hook: "excelExportable", filename: "export.xlsx", mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  "export-pdf": { format: "pdf", label: "Export PDF", hook: "pdfExportable", filename: "export.pdf", mediaType: "application/pdf" },
};

/** The most rows one export holds (Java's). */
export const MAX_EXPORTED_ROWS = 10_000;

const PLAIN_NUMBER = /^[+-]?[0-9]+([.,][0-9]+)?$/;

/** A value a spreadsheet would run as a formula is prefixed with `'` so it stays text: the cells come from what users
 *  typed, and somebody else opens the file. A plain number (-12.5, +34) is data and is left alone. */
function neutralized(value: string): string {
  return !value || !"=+-@\t\r".includes(value[0]!) || PLAIN_NUMBER.test(value) ? value : "'" + value;
}

function cell(raw: string): string {
  const value = neutralized(raw);
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** RFC 4180 CSV, UTF-8, `\n` line ends. */
export class CsvExporter extends ListingExporter {
  readonly format = "csv";

  export(listing: ListingExport): ExportedFile {
    const lines = [listing.columns.map((c) => cell(c.label)).join(",")];
    for (const row of listing.rows) lines.push(listing.columns.map((c) => cell(c.text(row))).join(","));
    return { content: Buffer.from(lines.join("\n") + "\n", "utf8") };
  }
}

export class Exporters {
  constructor(private readonly own: ListingExporter[] = []) {}

  for(format: ExportFormat): ListingExporter | undefined {
    return this.own.find((e) => e.format === format) ?? (format === "csv" ? new CsvExporter() : undefined);
  }

  /** Whether a list opted into the export an action id names. */
  optedIn(list: object, actionId: string): boolean {
    const spec = EXPORTS[actionId];
    const hook = spec && (list as unknown as Record<string, (() => boolean) | undefined>)[spec.hook];
    return typeof hook === "function" && hook.call(list) === true;
  }

  /** The export action ids a list advertises. */
  actions(list: object): string[] {
    return Object.keys(EXPORTS).filter((id) => this.optedIn(list, id));
  }

  /** The buttons a list gets: the ones it opted into that somebody can write. */
  buttons(list: object): { type: "Button"; label: string; actionId: string }[] {
    return this.actions(list)
      .filter((id) => this.for(EXPORTS[id]!.format))
      .map((id) => ({ type: "Button", label: EXPORTS[id]!.label, actionId: id }));
  }
}
