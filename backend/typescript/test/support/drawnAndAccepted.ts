// Every page any test draws, against `editableNow`: a field that goes out with no input is locked, and one that goes
// out with an input is not. So the next way to draw one without it is caught by whoever draws it first.
import { afterEach, beforeEach, expect } from "vitest";
import { mayWriteField } from "../../src/core/fieldAccess.js";
import { byCode, locks, unseen } from "../../src/core/editableNow.js";
import { viewFields, type FieldInfo } from "../../src/core/reflection.js";
import { currentRequest } from "../../src/core/request.js";
import { fieldClass } from "../../src/core/subresources.js";
import { SyncHandler } from "../../src/core/sync.js";

type J = Record<string, any>;
const wrong = new Set<string>();

function drawn(node: unknown, type: string, out: [string, J][]): void {
  if (Array.isArray(node)) for (const item of node) drawn(item, type, out);
  else if (node && typeof node === "object") {
    const at = node as J;
    const inside = at["type"] === "ServerSide" ? String(at["serverSideType"]) : type;
    if (at["type"] === "FormField" && at["fieldId"]) out.push([inside, at]);
    for (const value of Object.values(at)) drawn(value, inside, out);
  }
}

function declared(cls: Function, key: string): FieldInfo | undefined {
  let [type, found]: [Function | undefined, FieldInfo | undefined] = [cls, undefined];
  for (const step of key.split("-")) {
    found = type && viewFields(type).find((f) => f.name === step);
    type = found && fieldClass(found);
  }
  return found;
}

function look(handler: SyncHandler, answer: unknown): void {
  const { binding } = currentRequest();
  if (!binding) return;
  const fields: [string, J][] = [];
  drawn(JSON.parse(JSON.stringify(answer)), "", fields);
  for (const [name, field] of fields) {
    const cls = handler.registry.byTypeName(name);
    if (!cls || byCode(cls)) continue;
    const key = String(field["fieldId"]);
    const all = locks(handler.mapper, cls);
    if (!all.has(key)) continue;
    const step = declared(cls, key);
    // a step the user went past is drawn as a summary: they can go back and type
    if (!all.get(key) && viewFields(cls).some((f) => f.has("step"))) continue;
    const given = key in (binding.given ?? {});
    const shown = Boolean(field["readOnly"] || field["propertyRow"] || field["propertyCell"] || ["plainText", "badge", "bulletedList"].includes(field["stereotype"]));
    if (shown === (all.get(key) || given)) continue;
    // the object there may be of a class of its own, that a file locks: the binder asks that one
    if (shown && key.includes("-") && step?.owner && handler.registry.classes().some((c) => c.prototype instanceof step.owner! && viewFields(c).some((f) => f.name === step.name && !mayWriteField(f, c)))) continue;
    if (!shown && (given || unseen(handler.mapper, cls).includes(key) || ["disabled", "disabledUnless", "hidden"].some((m) => step?.has(m)))) continue;
    wrong.add(`${name}.${key} is ${shown ? "not " : ""}locked`);
  }
}

const proto = SyncHandler.prototype as unknown as { handleInner(...args: unknown[]): Promise<unknown> };
const { handleInner } = proto;
proto.handleInner = async function (this: SyncHandler, ...args: unknown[]) {
  const answer = await handleInner.apply(this, args);
  look(this, answer);
  return answer;
};
beforeEach(() => wrong.clear());
afterEach(() => expect([...wrong].sort((a, b) => a.localeCompare(b)), "what is drawn and what is accepted differ (editableNow)").toEqual([]));
