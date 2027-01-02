// A page's title: the declared @title, else a record's own toString(), else the class name humanized.
import { classMarker } from "../../uidl/meta.js";
import { humanize } from "../naming.js";
import { isComponent } from "../reflection.js";
import { supplier } from "../../uidl/suppliers.js";

function namesItself(instance: object): boolean {
  for (let p = Object.getPrototypeOf(instance); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    if (Object.prototype.hasOwnProperty.call(p, "toString")) return true;
  }
  return false;
}

/** Escapes a value so a label interpolator leaves it as written (Java's Templates.literal). */
export function templateLiteral(text: string): string {
  return text.includes("${") ? text.replace(/\\/g, "\\\\").replace(/\$\{/g, "\\${") : text;
}

export function recordTitle(cls: Function, instance: object | null | undefined): string {
  const actual = instance ? (instance.constructor as Function) : cls;
  // a TitleSupplier wins over @title (Java's PageMetadataExtractor.getTitle)
  const supplied = supplier<() => unknown>(instance, "title");
  if (supplied && !isComponent(instance!)) {
    const value = supplied();
    return value === null || value === undefined ? "" : String(value);
  }
  const declared = classMarker<string>(actual, "title");
  if (declared !== undefined) return declared;
  if (!instance || isComponent(instance) || !namesItself(instance)) return tabTitle(actual, instance);
  const text = String(instance);
  return text ? templateLiteral(text) : tabTitle(actual, instance);
}

/** A PageTitleSupplier's answer, else @pageTitle, else the class name humanized. */
function tabTitle(actual: Function, instance: object | null | undefined): string {
  const supplied = supplier<() => unknown>(instance, "pageTitle")?.();
  if (supplied) return String(supplied);
  return classMarker<string>(actual, "pageTitle") || humanize(actual.name);
}

export function titledByData(cls: Function, instance: object | null | undefined): boolean {
  const actual = instance ? (instance.constructor as Function) : cls;
  if (classMarker<string>(actual, "title") !== undefined) return false;
  if (instance && !isComponent(instance) && supplier(instance, "title")) return false;
  if (!instance || isComponent(instance) || !namesItself(instance)) return false;
  return Boolean(String(instance));
}

/** Whether the view declares a title: @title, or a TitleSupplier. */
export function declaresTitle(cls: Function, instance: object | null | undefined): boolean {
  const actual = instance ? (instance.constructor as Function) : cls;
  if (classMarker<string>(actual, "title") !== undefined) return true;
  return Boolean(instance && !isComponent(instance) && supplier(instance, "title"));
}
