// Who may read a field, asked by whatever draws one: the mapper, and the archetypes that compose
// their component fields into tiles.
import type { AccessGate } from "../uidl/decorators.js";
import { classMarker } from "../uidl/meta.js";
import { viewFields, type FieldInfo } from "./reflection.js";
import { currentRequest } from "./request.js";
import { fieldClass } from "./subresources.js";

const names = (value: unknown): string[] => (value === undefined || value === null ? [] : Array.isArray(value) ? value.map(String) : String(value).split(",").map((n) => n.trim()).filter(Boolean));

/** Whether the current caller meets an access gate (none declared: everybody does). In a definition a name
 *  or a list of them is short for the roles, and one name for a list of one. */
export function callerHolds(gate: AccessGate | string | string[] | undefined | null): boolean {
  if (!gate) return true;
  const wants = (typeof gate === "string" || Array.isArray(gate) ? { roles: gate } : gate) as Record<string, unknown>;
  const declared = [names(wants["roles"]), names(wants["groups"]), names(wants["scopes"]), names(wants["permissions"])];
  if (!declared.some((d) => d && d.length)) return true;
  const identity = currentRequest().identity;
  if (!identity) return false;
  const held = [identity.roles, identity.groups, identity.scopes, identity.permissions];
  return declared.every((wanted, i) => !wanted?.length || wanted.some((w) => (held[i] ?? []).includes(w)));
}

/** Whatever the YAML of `cls` says of its fields is known, also where another page shows it. Always true. */
function opened(cls: Function | undefined): boolean {
  if (cls) currentRequest().opened?.(cls);
  return true;
}

/** Whether the current caller may read a field: what fails it never reaches the wire. */
export const mayReadField = (f: FieldInfo): boolean =>
  opened(f.owner) &&
  callerHolds(f.marker<AccessGate>("eyesOnly")) && !(f.owner && currentRequest().hiddenOf?.get(f.owner)?.has(f.name));

/** The same of an object that is really a `real`: its own class counts too, not only the one the list or the field
 *  that holds it declares. */
export const mayReadIn = (real: Function | undefined, f: FieldInfo): boolean =>
  mayReadField(f) && (!real || real === f.owner || viewFields(real).every((own) => own.name !== f.name || mayReadField(own)));

/** `readOnlyUnless`, of the field or its class. */
export const leftOpen = (f: FieldInfo, owner: Function | undefined = f.owner): boolean =>
  callerHolds(f.marker<AccessGate>("readOnlyUnless")) && callerHolds(owner && classMarker<AccessGate>(owner, "readOnlyUnless"));

/** `disabledUnless` of the field. */
export const leftEnabled = (f: FieldInfo): boolean => callerHolds(f.marker<AccessGate>("disabledUnless"));

/** What the class itself says of writing a field. */
export const openedByItsClass = (f: FieldInfo, owner?: Function): boolean => callerHolds(f.marker<AccessGate>("eyesOnly")) && leftOpen(f, owner) && leftEnabled(f);

/** Whether the current caller may change a field: what its class says, and every definition file that is of it,
 *  wherever the object is. What the server says itself is not the caller's to be refused. */
export const mayWriteField = (f: FieldInfo, owner?: Function): boolean =>
  currentRequest().binding?.serverSays === true || (openedByItsClass(f, owner) && !isLocked(f) && mayReadField(f));

/** What the files of `parent` keep from the caller, they keep of the `cls` that is one too. */
export function inherit(cls: Function, parent: Function): void {
  opened(parent);
  hide(cls, [...(currentRequest().hiddenOf?.get(parent) ?? [])]);
  lock(cls, [...(currentRequest().lockedOf?.get(parent) ?? [])]);
}

/** Hides `names` of `cls` from the caller for the rest of the request. */
export function hide(cls: Function, names: string[] | undefined): void {
  note(currentRequest().hiddenOf, cls, names);
}

/** Keeps the caller from changing `names` of `cls` for the rest of the request. */
export function lock(cls: Function, names: string[] | undefined): void {
  note(currentRequest().lockedOf, cls, names);
}

/** Whether a layout keeps the current caller from changing a field. */
export const isLocked = (f: FieldInfo): boolean => Boolean(opened(f.owner) && f.owner && currentRequest().lockedOf?.get(f.owner)?.has(f.name));

/** A name with dashes is of a section the class nests: it is noted of the section's class. */
function note(of: Map<Function, Set<string>> | undefined, cls: Function, names: string[] | undefined): void {
  if (!of || !names?.length) return;
  of.set(cls, new Set([...(of.get(cls) ?? []), ...names]));
  for (const name of names) {
    const at = name.indexOf("-");
    const section = at > 0 ? viewFields(cls).find((f) => f.name === name.slice(0, at)) : undefined;
    const nested = section && fieldClass(section);
    if (nested) note(of, nested, [name.slice(at + 1)]);
  }
}

/** The names of a class's own fields the caller may not read. */
export const unreadable = (cls: Function): string[] => viewFields(cls).filter((f) => !mayReadField(f)).map((f) => f.name);

/** `state` without what the caller may not read of `cls`: what a page gives the list it embeds travels in its
 *  seal, which only the server opens. */
export function readableState<S extends Record<string, unknown>>(cls: Function, state: S, but: string[] = []): S {
  const hidden = new Set([...unreadable(cls), ...but]);
  return hidden.size ? (Object.fromEntries(Object.entries(state).filter(([k]) => !hidden.has(k))) as S) : state;
}
