// Where the rows of an editable grid field are edited: in the row itself or in a form of their own.
// The ONE place that decides it, for the mapping, the "+" action and the save (Java's RowEditing, the
// same rule).
//
// What the app declares wins: @inlineEditing() is the row, @detailForm() the form. With no declaration
// the row is edited in place when it is small — at most MAX_COLUMNS fields to fill in, each a plain
// text, number, yes/no, date or choice — and everything the row holds is in its cells: a field the grid
// does not show, one whose editing depends on the caller or on the other values, or a row with buttons
// of its own needs the form.
import { randomUUID } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import type { Mapper } from "./mapper/mapper.js";
import { methodsWith, viewFields, type FieldInfo } from "./reflection.js";

/** How many fields a row edited in place may have. More than five inputs side by side leave each one
 *  narrower than what is typed in it on a form's usual width (about 60rem). */
export const MAX_COLUMNS = 5;

/** The field attribute the cells' constraints travel in: `{fieldId, condition, message}` entries whose
 *  conditions read the ROW as `state`. */
export const VALIDATIONS_ATTRIBUTE = "rowValidations";

const FORM_ONLY = [
  "hiddenInList", "hiddenInCreate", "hiddenInEditor", "details", "editableOnlyWhenCreating",
  "generatedValue", "disabled", "disabledUnless", "readOnlyUnless", "eyesOnly",
];

/** Whether the rows of `f` — an editable list — are edited in the grid's own cells. */
export function editedInPlace(mapper: Mapper, f: FieldInfo): boolean {
  const rowType = mapper.gridRowType(f);
  if (!rowType) return false;
  if (f.has("inlineEditing")) return true;
  // with @onRowSelected() a click on the row already does something else
  if (f.has("detailForm") || f.has("onRowSelected")) return false;
  return isSmall(mapper, rowType);
}

function isSmall(mapper: Mapper, rowType: Function): boolean {
  if (classMarker<boolean>(rowType, "readOnly") || classMarker<boolean>(rowType, "plainText")) return false;
  if (methodsWith(rowType, "button").length || methodsWith(rowType, "toolbar").length) return false;
  let toFillIn = 0;
  for (const f of viewFields(rowType)) {
    const hidden = f.marker("hidden");
    if (hidden === true || hidden === "") continue;
    if (hidden !== undefined || FORM_ONLY.some((m) => f.has(m))) return false;
    if (f.has("readOnly")) continue;
    if (!isPlainInput(mapper, f)) return false;
    toFillIn++;
  }
  return toFillIn > 0 && toFillIn <= MAX_COLUMNS;
}

/** A field a cell edits as well as a form would: no widget of its own (a text area, a lookup…). */
function isPlainInput(mapper: Mapper, f: FieldInfo): boolean {
  const stereotype = mapper.stereotypeOf(f, f.has("plainText"), f.has("multiline"));
  if (f.type.kind === "enum") return ["select", "radio", "combobox", "regular"].includes(stereotype);
  return ["regular", "money"].includes(stereotype) && ["string", "integer", "number", "bool", "date"].includes(f.type.kind);
}

/** A fresh row as the one "+" appends: with an id of its own and the defaults its type gave it
 *  (`_initial`), which mark it as added and tell one nobody filled in. */
export function newRow(row: Json): Json {
  const initial = Object.fromEntries(Object.entries(row).filter(([k, v]) => !k.startsWith("_") && !isBlank(v)));
  return { ...row, _rowNumber: randomUUID(), _initial: initial };
}

/** Whether `row` is one the user added in which nothing was filled in: every value blank, zero, false
 *  or the one the row came with. */
export function isBlankRow(row: unknown): boolean {
  const values = row as Json | null;
  const initial = values?.["_initial"] as Json | undefined;
  if (!values || typeof initial !== "object" || initial === null) return false;
  return Object.entries(values).every(([k, v]) => k.startsWith("_") || isBlank(v) || (k in initial && String(initial[k]) === String(v)));
}

function isBlank(value: unknown): boolean {
  if (value === null || value === undefined || value === false || value === 0) return true;
  if (typeof value === "string") return value.trim() === "";
  return Array.isArray(value) && value.length === 0;
}
