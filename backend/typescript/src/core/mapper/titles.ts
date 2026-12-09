// A page's title: the declared @title, else a record's own toString(), else the class name humanized.
import { classMarker } from "../../uidl/meta.js";
import { humanizeTypeName } from "../naming.js";
import { isComponent } from "../reflection.js";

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
  const declared = classMarker<string>(actual, "title");
  if (declared !== undefined) return declared;
  if (!instance || isComponent(instance) || !namesItself(instance)) return humanizeTypeName(actual.name);
  const text = String(instance);
  return text ? templateLiteral(text) : humanizeTypeName(actual.name);
}

export function titledByData(cls: Function, instance: object | null | undefined): boolean {
  const actual = instance ? (instance.constructor as Function) : cls;
  if (classMarker<string>(actual, "title") !== undefined) return false;
  if (!instance || isComponent(instance) || !namesItself(instance)) return false;
  return Boolean(String(instance));
}
