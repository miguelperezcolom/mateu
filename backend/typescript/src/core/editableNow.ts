// Can THIS user edit THIS field of THIS page, as the server draws it?
//
// What a page says of a field its user cannot edit is the server's to say. The rule is written the safe way
// round: a field is the user's only when the answer is yes; every other one, of a kind known here or not,
// keeps the server's value. A lock nobody can answer for (its code fails) is a lock. The shared table is
// conformance/lists-in-tabs/editable-now.json.
import type { AccessGate } from "../uidl/decorators.js";
import { supplier } from "../uidl/suppliers.js";
import type { Mapper } from "./mapper/mapper.js";
import { isTechnicalId } from "./mapper/mapper.js";
import { methodsWith, viewFields, type FieldInfo } from "./reflection.js";
import { currentRequest } from "./request.js";
import { fieldClass, isOrchestrator, isSubresource } from "./subresources.js";
import { editable } from "./validation.js";

/** What a form declares to lock or hide its fields in code. */
const SUPPLIERS = ["isReadOnly", "isHidden", "isDisabled", "stereotypeOf"];

/** The stereotypes every renderer draws as a value, never as an input. */
const SHOWN = ["plainText", "badge", "bulletedList"];

/** The markers of what is drawn as a value, or not at all. */
const VALUES = ["bulletedList", "notice", "text", "version"]; // a status only when read-only: `editable` says that

const isShown = (stereotype: unknown): boolean => SHOWN.includes(String(stereotype));

/** Whether what is DECLARED of the field, for this caller, leaves it without an input. */
function declared(mapper: Mapper, cls: Function, f: FieldInfo): boolean {
  const mode = currentRequest().crudMode;
  return (
    !editable(mapper, cls, f) ||
    // always: one hidden or disabled while an expression holds is an input when it does not
    f.marker("disabled") === true ||
    f.marker("hidden") === true ||
    VALUES.some((marker) => f.has(marker)) ||
    isShown(f.marker("stereotype")) ||
    f.has("generatedValue") ||
    (mode !== "new" && f.has("editableOnlyWhenCreating")) ||
    ((mode === "edit" || mode === "new") && isTechnicalId(f)) ||
    !mapper.visible(f) ||
    !mapper.authorized(f.marker<AccessGate>("eyesOnly"))
  );
}

const answering = new WeakMap<Function, string[]>();

function suppliersOf(cls: Function): string[] {
  let known = answering.get(cls);
  if (!known) {
    let made: object = cls.prototype as object;
    try {
      made = new (cls as new () => object)(); // one may be a field that holds a function
    } catch {
      // its methods are what there is to see
    }
    answering.set(cls, (known = SUPPLIERS.filter((name) => supplier(made, name) !== undefined)));
  }
  return known;
}

const code = new WeakMap<Function, boolean>(); // of the class alone: the same for every caller

/** Whether code of `cls`, or of a section it nests, decides what can be edited. */
export function byCode(cls: Function, within: Function[] = []): boolean {
  const known = code.get(cls);
  if (known !== undefined) return known;
  const decides =
    suppliersOf(cls).length > 0 ||
    viewFields(cls).some((f) => {
      const nested = fieldClass(f);
      return !!nested && nested !== cls && !within.includes(nested) && !isOrchestrator(nested) && byCode(nested, [...within, cls]);
    });
  if (!within.length) code.set(cls, decides);
  return decides;
}

function byItsCode(cls: Function, page: unknown, name: string): boolean {
  return suppliersOf(cls).some((asked) => {
    try {
      const answer = supplier<(field: string) => unknown>(page, asked);
      if (!answer) return true; // nobody to ask
      return asked === "stereotypeOf" ? isShown(answer(name)) : Boolean(answer(name));
    } catch (e) {
      console.warn(`[mateu] ${cls.name}.${asked}(${name}) failed, and the field counts as locked:`, e);
      return true; // whoever cannot say does not unlock
    }
  });
}

/** Whether the field `f` of `page` that holds a section locks what it holds. */
export const shuts = (mapper: Mapper, page: object, f: FieldInfo): boolean => declared(mapper, page.constructor as Function, f) || byItsCode(page.constructor as Function, page, f.name);

/** The fields of the sections drawn as a list of properties, or dense: no inputs — but in one that holds tabs
 *  or a list, which is drawn as any other; and a grid or a form of its own in one stays as it is. */
function shownSections(mapper: Mapper, cls: Function): Set<string> {
  type Section = { propertyList?: boolean; dense?: boolean };
  const groups: { section: Section | undefined; fields: FieldInfo[] }[] = [{ section: undefined, fields: [] }];
  for (const f of viewFields(cls)) {
    const section = f.marker<Section>("section");
    if (section && JSON.stringify(section) !== JSON.stringify(groups.at(-1)!.section)) groups.push({ section, fields: [] });
    groups.at(-1)!.fields.push(f);
  }
  const shown = groups.filter(({ section, fields }) => (section?.propertyList || section?.dense) && !fields.some((f) => f.has("tab") || isSubresource(f)));
  return new Set(shown.flatMap(({ fields }) => fields.filter((f) => !fieldClass(f) && !mapper.gridRowType(f)).map((f) => f.name)));
}

/** The fields of the step a wizard shows what it did in: nobody edits those. */
function resultStep(cls: Function): Set<string> {
  if (!methodsWith(cls, "wizardCompletion").length) return new Set();
  const steps = viewFields(cls).map((f) => [f.name, f.marker<number>("step") ?? 1] as const);
  const last = Math.max(1, ...steps.map(([, step]) => step));
  return new Set(last > 1 ? steps.filter(([, step]) => step === last).map(([name]) => name) : []);
}

/** Every simple field of `cls` and of the sections it nests: its key (`section-field`), and whether this
 *  caller cannot edit it. `page`: the page as the server builds it, that its suppliers are asked on; without
 *  one only what is declared counts. */
export function locks(mapper: Mapper, cls: Function, page?: object): Map<string, boolean> {
  const out = new Map<string, boolean>();
  const walk = (type: Function, held: unknown, prefix: string, withinALock: boolean, within: Function[]): void => {
    const [results, shown] = [resultStep(type), shownSections(mapper, type)];
    for (const f of viewFields(type)) {
      const nested = fieldClass(f);
      if (nested && (isOrchestrator(nested) || isSubresource(f))) continue;
      const locked = withinALock || shown.has(f.name) || results.has(f.name) || declared(mapper, type, f) || (page !== undefined && byItsCode(type, held, f.name));
      if (!nested) out.set(prefix + f.name, locked);
      else if (nested !== type && !within.includes(nested)) walk(nested, (held as Record<string, unknown> | null | undefined)?.[f.name], `${prefix}${f.name}-`, locked, [...within, type]);
    }
  };
  walk(cls, page, "", false, []);
  return out;
}

/** The keys of what the caller may not even see of `cls`: no text for them carries it. */
export function unseen(mapper: Mapper, cls: Function, prefix = "", within: Function[] = []): string[] {
  return viewFields(cls).flatMap((f) => {
    if (!mapper.permitted(f)) return [prefix + f.name];
    const nested = fieldClass(f);
    return nested && nested !== cls && !within.includes(nested) && !isOrchestrator(nested) ? unseen(mapper, nested, `${prefix}${f.name}-`, [...within, cls]) : [];
  });
}
