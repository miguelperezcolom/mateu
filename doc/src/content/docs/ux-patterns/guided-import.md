---
title: Guided import
description: A wizard that turns a user's CSV into typed, validated records — upload, map columns, review problems, import.
---

**Status:** ✅ Implemented

## Intent

Let end users **load data in bulk from a spreadsheet** — a price list, an initial product
catalogue, a batch of bookings — without asking IT to write a loader. The user brings a CSV that
almost never matches your model exactly: different column names, a `;` separator, missing cells,
`"quoted, values"`. A guided wizard absorbs those differences: it maps columns to fields, shows
what will fail **before** anything is written, and imports only the clean rows.

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

Extend `ImportWizard<Row>` and implement `importRows` — the wizard contributes the four steps:

```java
@UI("/product-import")
@EyesOnly(roles = "stock-manager")   // who may import
public class ProductImport extends ImportWizard<Product> {

    @Override
    protected void importRows(List<Product> rows, HttpRequest httpRequest) {
        rows.forEach(repository::save);
    }
}
```

with a plain row class carrying the usual bean-validation annotations:

```java
public class Product {
    @NotEmpty String name;
    int units;
    boolean active;
}
```

The four steps:

1. **Upload** — a `@FileUpload(accept = ".csv")` field (the file is read client-side into a data
   URI, so no upload endpoint is involved) or a textarea to paste the CSV. Both `,` and `;`
   separators are detected automatically; quoted fields may embed separators, quotes and newlines.
2. **Mapping** — one grid row per CSV column showing a sample value from the first data row. The
   *target field* cell is an inline select over the row class's assignable fields, pre-filled by
   name similarity (exact case-insensitive match, then containment). Leave it blank to skip a
   column. A field takes one column: two columns that look equally like one are left blank for the
   user to choose, and two that go to the same field can't be imported until one of them changes.
3. **Validation** — the report: valid/invalid row counts plus one issue line per problem, with the
   CSV line number, column, offending value and reason — conversion failures (`"abc"` into an
   `int`, a non-ISO date) and constraint violations (`@NotNull`, `@NotEmpty`, `@NotBlank`,
   `@Min`, `@Max`). This step carries the **Import** button.

   A row with fewer values than the header is fine: a spreadsheet leaves out the last empty cells,
   and those fields keep their class's default. So are spare separators at the end of a row. A row
   with **more** values than columns is a problem and isn't imported: it usually has a separator
   inside a value that isn't in quotes (`9,25`). Quotes that are never closed stop the wizard at
   the first step, with their line, since the rest of the file can't be told apart.
4. **Result** — how many rows were imported and how many skipped.

Only the valid rows reach `importRows`, already **typed** (`List<Product>`, coerced basics:
strings, numbers, booleans, enums, ISO `LocalDate`/`LocalDateTime`/`LocalTime`).

A boolean is read in the ways that spreadsheets and other systems write it, in capitals or not: `true`, `t`, `yes`, `y`, `1`
and `on` are true; `false`, `f`, `no`, `n`, `0` and `off` are false; and so are their Spanish, French, German, Portuguese and
Italian words (`VERDADERO`, `sí`, `FAUX`, `nein`…). Any other word is a problem of its row, never a false. An empty cell leaves
the field with its class's default.

### Who may import

`importRows` is your code and writes to your store, so the roles that you give to
[the address of a record](/define/yaml/permissions/#what-the-address-of-a-record-covers) or to a list don't reach it: a
row with the id of an existing record can change that record. Put the role on the wizard's class, as above. If those who may
import can't change every record, check each row in `importRows` too.

### Fields with roles

A field that the user may not see or change (`@EyesOnly`, `@ReadOnlyUnless`, `@DisabledUnless`, or the same rules in a
YAML file of the row class) takes no column: it isn't offered in the mapping, and a value for it in the CSV never
reaches `importRows`.

- The validation step says how many columns were left out, whatever the reason.
- If a constraint needs a value there, the row isn't imported.

A field the user may not write has the class's default in the rows that `importRows` receives. If your `importRows` updates
existing records, keep the stored value of those fields yourself.

A read-only or a hidden field with no role is imported, as any other.

- `rowClass()` defaults to the `Row` generic argument; override it when generics can't tell.
- Override `title()` for a custom heading (default: *Import Product*).
- Everything is standard wizard machinery — the progress indicator, Back/Next, cross-step state —
  so `@WizardProgress(STEPS)` and the other wizard options apply.

## The `@FileUpload` field

The upload step is built on a reusable piece: annotate any `String` field with
`@FileUpload(accept = ".csv")` and it renders as a generic file picker (chosen file's name +
Remove button, no preview — the generic sibling of `@UploadableImage`). The picked file travels in
the field value as a **data URI**, with the original file name embedded as a `name=` data-URI
parameter so it can be shown again and used as the download name; decode everything after the
first comma as base64 on the server.

```java
@FileUpload(accept = "application/pdf")
String contract;
```

## Principles served

- **Workflow over screens** — a multi-step task (upload → map → verify → commit) modeled as one
  guided flow instead of a form dump.
- **Recoverability** — nothing is written until the user has seen exactly which rows will fail
  and why; bad rows are skipped, never half-imported.

## Related

- [Bulk actions](/ux-patterns/bulk-actions/) — operating on many existing records at once
- [Inline CRUD editing](/ux-patterns/inline-crud-editing/) — the same in-place cell editors the
  mapping grid uses

**See it live in the Explorer:** [Import wizard](https://explorer.mateu.io/archetypes/processes/import-wizard)
