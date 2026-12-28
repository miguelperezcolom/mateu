// A @lookup field's options, asked for as the user types: `search-<field>`, or with the whole id of a nested form's
// field (`search-supplier-address-city`). A view declares the search of every lookup it draws for the caller, and
// answers no other.
import { MateuForbiddenException } from "../uidl/messages.js";
import type { Json } from "../dtos/build.js";
import { isNestedFormField, type Mapper } from "./mapper/mapper.js";
import { viewFields, type FieldInfo } from "./reflection.js";
import type { RunActionRq } from "./request.js";
import type { Increment, SyncHandler } from "./sync.js";
import { increment } from "./sync.js";
import { typeName } from "./registry.js";

const SEARCH = "search-";

/** As far as a view's nested forms are walked for their other actions. */
const MAX_FORMS = 7;

export const isLookupSearch = (actionId: string | null | undefined): boolean => !!actionId?.startsWith(SEARCH);

function drawn(mapper: Mapper, f: FieldInfo, holder: object | null): boolean {
  if (!mapper.visible(f) || f.marker("hidden") === true) return false;
  const isHidden = (holder as { isHidden?: (name: string) => boolean } | null)?.isHidden;
  return typeof isHidden !== "function" || !isHidden.call(holder, f.name);
}

/** The class of the form `f` holds, unless one of that class already holds it (it is not drawn again). */
function formOf(f: FieldInfo, value: object | null | undefined, holders: Function[]): Function | undefined {
  if (!isNestedFormField(f) || f.has("lookup") || holders.length > MAX_FORMS) return undefined;
  const cls = value ? (value.constructor as Function) : (f.type as { cls: Function }).cls;
  return holders.includes(cls) ? undefined : cls;
}

/** The searches of the lookups in the nested forms among `fields` (all of the view's, by default). */
export function nestedLookupActions(mapper: Mapper, cls: Function, instance: object | null, fields: FieldInfo[] = viewFields(cls)): Json[] {
  const out: Json[] = [];
  const walk = (level: FieldInfo[], holder: object | null, prefix: string, holders: Function[]) => {
    const shown = level.filter((f) => drawn(mapper, f, holder));
    if (prefix) for (const f of shown) if (f.has("lookup")) out.push({ id: `${SEARCH}${prefix}${f.name}`, validationRequired: false });
    for (const f of shown) {
      const value = (holder as Record<string, unknown> | null)?.[f.name] as object | null | undefined;
      const form = formOf(f, value, holders);
      if (form) walk(viewFields(form), value ?? null, `${prefix}${f.name}-`, [...holders, form]);
    }
  };
  walk(fields, instance, "", [cls]);
  return out;
}

/** The lookups of the nested forms the caller is shown, with the object holding each. */
export function nestedLookupValues(mapper: Mapper, cls: Function, instance: object): { prefix: string; owner: object; field: FieldInfo }[] {
  const out: { prefix: string; owner: object; field: FieldInfo }[] = [];
  const walk = (holder: object, type: Function, prefix: string, holders: Function[]) => {
    for (const f of viewFields(type).filter((f) => drawn(mapper, f, holder) && mapper.permitted(f))) {
      if (prefix && f.has("lookup")) out.push({ prefix, owner: holder, field: f });
      const value = (holder as Record<string, unknown>)[f.name] as object | null | undefined;
      const form = value ? formOf(f, value, holders) : undefined;
      if (value && form) walk(value, form, `${prefix}${f.name}-`, [...holders, form]);
    }
  };
  walk(instance, cls, "", [cls]);
  return out;
}

/** The lookup field `path` names and the object holding it; undefined when none drawn for the caller is. */
function find(mapper: Mapper, form: object, path: string[], fields: FieldInfo[]): { owner: object; field: FieldInfo } | undefined {
  let owner = form;
  let level = fields;
  const holders = [form.constructor as Function];
  for (const [i, name] of path.entries()) {
    const field = level.find((f) => f.name === name);
    if (!field || !drawn(mapper, field, owner)) return undefined;
    if (i === path.length - 1) return field.has("lookup") ? { owner, field } : undefined;
    const cls = formOf(field, (owner as Record<string, unknown>)[name] as object | null, holders);
    const value = cls && mapper.nestedValue(owner, field);
    if (!cls || !value) return undefined;
    owner = value;
    holders.push(cls);
    level = viewFields(cls);
  }
  return undefined;
}

const whole = (value: unknown, otherwise: number): number => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n >= 0 && value !== null && value !== undefined && value !== "" ? n : otherwise;
};

/**
 * Answers a lookup's search: the options the object holding the field gives for it, or else the ones `suppliers` give
 * for its whole id, that contain the typed text, a page at a time.
 * `form` is the object on screen, with the request's state; `fields`, the ones of it that are drawn.
 */
export function answerLookup(handler: SyncHandler, rq: RunActionRq, form: object, suppliers: object[] = [], fields: FieldInfo[] = viewFields(form.constructor as Function)): Increment {
  const mapper = handler.mapper;
  const id = (rq.actionId ?? "").slice(SEARCH.length);
  const found = find(mapper, form, id.split("-"), fields);
  if (!found) throw new MateuForbiddenException(`no such action '${(rq.actionId ?? "").slice(0, 120)}' on ${typeName(form.constructor as Function)}`);
  let options = mapper.fieldOptions(found.field, found.owner);
  for (const supplier of [form, ...suppliers]) {
    const supplied = options.length ? undefined : (supplier as { options?: (field: string) => unknown[] | null }).options?.(id);
    if (supplied?.length) options = supplied.map((o) => mapper.asOption(o));
  }
  if (!options.length) return handler.error(`no lookup options supplier found for field ${id}`);
  const text = String(rq.parameters?.["searchText"] ?? "").toLowerCase();
  const pageNumber = whole(rq.parameters?.["page"], 0);
  const pageSize = whole(rq.parameters?.["size"], 50) || 50;
  const matching = options.filter((o) => String(o["label"] ?? "").toLowerCase().includes(text));
  const content = matching.slice(pageNumber * pageSize, (pageNumber + 1) * pageSize);
  return increment({
    fragments: [{ targetComponentId: handler.target(rq), data: { [id]: { content, pageSize, pageNumber, totalElements: matching.length } }, action: "Replace" }],
  });
}
