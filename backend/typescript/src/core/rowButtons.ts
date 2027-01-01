// The row buttons of a form's own list (Java's FormGridRowActions): a list field whose row class holds a
// ColumnAction. They work as in a listing: `new ColumnAction("move", "Move")` runs the form's `move(row)`.
import { ColumnAction, ColumnActionGroup } from "../uidl/rowActions.js";
import { viewFields, type FieldInfo, type FieldType } from "./reflection.js";
import { Component } from "../uidl/components.js";
import { crudElementType, ListingBase } from "../uidl/crud.js";

export const ROW_ACTION_PREFIX = "action-on-row-";
/** What the form advertises for them, as a listing does. */
export const ADVERTISED = ROW_ACTION_PREFIX + "*";

export function isRowActionType(type: FieldType): boolean {
  return type.kind === "class" && (type.cls === ColumnAction || type.cls === ColumnActionGroup);
}

export function hasRowActions(rowType: Function): boolean {
  return viewFields(rowType).some((f) => isRowActionType(f.type));
}

function rowTypeOf(f: FieldInfo): Function | undefined {
  return f.type.kind === "list" && f.type.of.kind === "class" && !(f.type.of.cls === Component || f.type.of.cls.prototype instanceof Component) ? f.type.of.cls : undefined;
}

/** The form's lists whose rows carry buttons; none for a listing or a crud. */
export function rowLists(cls: Function): { field: FieldInfo; rowType: Function }[] {
  if (cls.prototype instanceof ListingBase || crudElementType(cls)) return [];
  return viewFields(cls).flatMap((field) => {
    const rowType = rowTypeOf(field);
    return rowType && hasRowActions(rowType) ? [{ field, rowType }] : [];
  });
}

/** The row class of the first list with a button for `name` in `instance`, as the server built it. */
export function offeringList(instance: object, name: string): Function | undefined {
  const offers = (a: unknown): boolean =>
    a instanceof ColumnActionGroup
      ? a.actions.some(offers)
      : a instanceof ColumnAction && (a.methodNameInCrud === name || (a.children ?? []).some(offers));
  return rowLists(instance.constructor).find(({ field, rowType }) =>
    (((instance as Record<string, unknown>)[field.name] as object[] | undefined) ?? []).some((row) =>
      viewFields(rowType).some((c) => offers((row as Record<string, unknown>)[c.name])),
    ),
  )?.rowType;
}
