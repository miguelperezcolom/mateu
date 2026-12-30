// The listing export port (Java's ListingExporter / ListingExport / ExportedFile). Mateu ships the UI
// of exporting — the Export buttons, which columns, rows and filters are exported, and the download —
// but no spreadsheet or PDF engine: the application writes those files with the library of its choice.
//
//   class ExcelExporter extends ListingExporter {
//     readonly format = "excel";
//     async export(e: ListingExport) {
//       const rows = e.rows.map((row) => e.columns.map((c) => c.text(row)));
//       return { content: await writeXlsx(e.columns.map((c) => c.label), rows) };
//     }
//   }
//
// Register the class with the views (createMateu([...])) or pass an instance in `exporters`. A list
// offers a format when it says so (csvExportable() / excelExportable() / pdfExportable()) and, for
// Excel and PDF, while an exporter for the format exists. CSV has a built-in writer, which a CSV
// exporter of yours replaces.

export type ExportFormat = "csv" | "excel" | "pdf";

export interface ExportColumn {
  /** The row field. */
  readonly id: string;
  /** The header, labelled like the grid's. */
  readonly label: string;
  /** The raw value of the row in this column; null for what the file's user may not read. */
  value(row: unknown): unknown;
  /** The value as text ("" for none): enums by name, dates ISO. */
  text(row: unknown): string;
}

export interface ListingExport {
  readonly format: ExportFormat;
  readonly title: string;
  /** The visible columns of the list, in order. */
  readonly columns: ExportColumn[];
  /** The WHOLE filtered result (same search text and filters as the list on screen), up to 10,000 rows. */
  readonly rows: unknown[];
  readonly searchText: string;
}

/** The file an exporter wrote. Without a media type or a file name, the format's own are used. */
export interface ExportedFile {
  content: Uint8Array;
  mediaType?: string;
  filename?: string;
}

export abstract class ListingExporter {
  abstract readonly format: ExportFormat;
  abstract export(listing: ListingExport): ExportedFile | Promise<ExportedFile>;
}
