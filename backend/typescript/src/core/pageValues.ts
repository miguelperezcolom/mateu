// What a page says of the fields its user cannot edit, for what the server does on its behalf.
//
// A proxied REST source (`${state.bookingId}` in its url, headers or body) and the re-check of an action's
// `enabledWhen` read the state of the request. For a field the user cannot edit, or the page's address
// names, that state is not the request's to say: `checked` answers it as the page does — its address, else
// what this server signed when it drew the page (`signed`), else the page built anew with nothing from the
// request. A page that says something else with no signature (one opened before this version, or a made-up
// request) is refused: the user reloads it.
import { createHash, timingSafeEqual } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { classMarker } from "../uidl/meta.js";
import { UserFacingException } from "../uidl/messages.js";
import { lookOf } from "./actionEnablement.js";
import { methodMarkers, viewFields } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { mountOf } from "./routedTabs.js";
import { fieldClass, isOrchestrator, isSubresource } from "./subresources.js";
import type { SyncHandler } from "./sync.js";
import { callerHash, Uploads } from "./uploads.js";

export const PAGE_SEAL = "_pageSeal";
const TTL = 8 * 3600_000;
const DIGEST = "#sha256:";
const RELOAD = "This page is out of date. Reload it and try again.";
const uploadsOf = new WeakMap<object, Uploads>();

interface Opened {
  values: Json;
  here: boolean;
}

/** `state` — a request's, with whatever its parameters or its rows laid over it — with every field the
 *  request may not decide as the page says it. `but`: left as they are. */
export function checked(state: Json, but: string[] = []): Json {
  const says = currentRequest().pageValues?.says();
  if (!says) return state;
  const out = { ...state };
  for (const [key, value] of Object.entries(says)) if (!but.includes(key)) lay(out, key, value);
  const { stored, whole } = recordOf() ?? {};
  if (stored) for (const [key, locked] of fieldsOf(stored.constructor as Function)) if (locked || whole) lay(out, key, at(stored, key));
  return out;
}

/** This request is of the record `stored`, as the store has it now: what the user cannot edit of it (`whole`:
 *  anything, on a page that edits nothing) is that one's to say. */
export function ofRecord(stored: object | null | undefined, whole = false): void {
  const values = currentRequest().pageValues;
  if (values) values.record = { stored: stored ?? undefined, whole };
}

/** The record this request is of, when it is of one. */
export const recordOf = (): PageValues["record"] => currentRequest().pageValues?.record;

/** `component`, a page, carrying the signature of what it says of the fields its user cannot edit. */
export const signed = (component: Json): Json => currentRequest().pageValues?.sign(component) ?? component;

/** The request in flight: its handler (the routes, the binder, the secret) and itself. */
export class PageValues {
  private known: Json | undefined;
  /** undefined in it: the store has it no more. */
  record?: { stored: object | undefined; whole: boolean };

  constructor(private readonly handler: SyncHandler, private readonly rq: RunActionRq) {}

  says(): Json {
    return (this.known ??= this.pageSays());
  }

  private pageSays(): Json {
    const { rq, handler } = this;
    const match = handler.routes?.match(mountOf(handler.routes, rq.route, rq.serverSideType) ?? rq.route);
    const address: Json = match ? { ...match.pathParams, ...((match.entry.fixedParams as Json | undefined) ?? {}) } : {};
    const cls = handler.registry.resolve(rq.serverSideType, rq.route);
    if (!cls || isOrchestrator(cls)) return address;
    const opened = this.open(cls);
    const out: Json = {};
    let silent: object | undefined;
    for (const [key, locked] of fieldsOf(cls)) {
      const raw = stateAt(rq.componentState ?? {}, key);
      if (opened && key in opened.values && (opened.here || !(key in address)) && canonical(short(raw)) === canonical(opened.values[key])) out[key] = raw;
      else if (key in address) out[key] = address[key];
      else if (!locked) continue;
      else if (opened && key in opened.values) out[key] = String(opened.values[key]).startsWith(DIGEST) ? undefined : opened.values[key];
      else {
        const said = at((silent ??= this.silent(cls, address)), key);
        out[key] = said === null || said === undefined || said === "" ? currentRequest().query?.[key] : said;
        if (!opened && raw !== undefined && raw !== null && canonical(raw) !== canonical(out[key])) throw new UserFacingException(RELOAD);
      }
    }
    return out;
  }

  /** The page as its own code leaves it when the request says nothing (as far as its code gets). */
  private silent(cls: Function, address: Json): object {
    const page = new (cls as new () => object)();
    try {
      this.handler.bindState(page, address);
    } catch {
      // what it says until then is what it says
    }
    return page;
  }

  sign(component: Json): Json {
    const initial = component["initialData"] as Json | undefined;
    const cls = this.handler.registry.byTypeName(component["serverSideType"] as string);
    if (!initial || !cls || isOrchestrator(cls) || !isAskedFor(cls, component)) return component;
    // what the request said and the page does not: nothing the page answers with is new then, for its code
    // may have made it of that
    let doubtful = true;
    try {
      const sent = this.rq.componentState ?? {};
      doubtful = Object.entries(this.says()).some(([key, value]) => (stateAt(sent, key) ?? null) !== null && canonical(stateAt(sent, key)) !== canonical(value));
    } catch (e) {
      if (!(e instanceof UserFacingException)) throw e;
    }
    const before = this.open(cls)?.values ?? {};
    const values: Json = {};
    for (const [key, locked] of fieldsOf(cls)) {
      const value = short(stateAt(initial, key)) ?? null;
      if (locked && (!doubtful || (key in before && canonical(before[key]) === canonical(value)))) values[key] = value;
    }
    if (!Object.keys(values).length) return component;
    const payload = JSON.stringify([typeName(cls), pathOf(this.rq), callerHash(currentRequest().identity), Date.now() + TTL, values]);
    return { ...component, initialData: { ...initial, [PAGE_SEAL]: `${Buffer.from(payload).toString("base64url")}.${this.signature(payload)}` } };
  }

  private open(cls: Function): Opened | undefined {
    const token = this.rq.componentState?.[PAGE_SEAL];
    if (typeof token !== "string") return undefined;
    const [body, signature] = token.split(".", 2);
    const payload = Buffer.from(body ?? "", "base64url").toString();
    const mine = Buffer.from(this.signature(payload));
    const theirs = Buffer.from(signature ?? "");
    if (mine.length !== theirs.length || !timingSafeEqual(mine, theirs)) return undefined;
    const [of, path, caller, until, values] = JSON.parse(payload) as [string, string, string, number, Json];
    if (of !== typeName(cls) || caller !== callerHash(currentRequest().identity) || until < Date.now()) return undefined;
    return { values, here: path === pathOf(this.rq) };
  }

  /** Not a signature an upload ticket could be mistaken for. */
  private signature(payload: string): string {
    let uploads = this.handler.mapper.uploads ?? uploadsOf.get(this.handler);
    if (!uploads) uploadsOf.set(this.handler, (uploads = new Uploads()));
    return uploads.signatureOf(`page-values|${payload}`);
  }
}

/** Whether the server does anything for this page that reads its state. */
function isAskedFor(cls: Function, component: Json): boolean {
  if (((component["actions"] as Json[] | undefined) ?? []).some((a) => a["id"] === "__restfetch__")) return true;
  const proto = cls.prototype as { component?: unknown; appActions?: unknown };
  if (typeof proto.component === "function" || typeof proto.appActions === "function") return true;
  for (let p = cls.prototype as object | null; p && p !== Object.prototype; p = Object.getPrototypeOf(p) as object | null)
    if (Object.getOwnPropertyNames(p).map((name) => lookOf(methodMarkers(cls, name))).some((look) => !!look?.enabledWhen || !!look?.selection)) return true;
  return false;
}

/** Every field of `cls` and of the sections it nests: its key, and whether the user cannot edit it. */
function fieldsOf(cls: Function, prefix = "", within: Function[] = []): [string, boolean][] {
  const whole = classMarker<boolean>(cls, "readOnly") === true;
  return viewFields(cls).flatMap((f): [string, boolean][] => {
    const nested = fieldClass(f);
    if (!nested) return [[prefix + f.name, whole || f.has("readOnly") || f.has("plainText") || f.marker("hidden") === true]];
    return nested === cls || within.includes(nested) || isOrchestrator(nested) || isSubresource(f) ? [] : fieldsOf(nested, `${prefix}${f.name}-`, [...within, cls]);
  });
}

const pathOf = (rq: RunActionRq): string => normalizeRoute((rq.route ?? "").split("?")[0]);

/** A nested form's part of its host's state: its map, with the flattened `<key>-*` entries over it. */
export function nestedStateOf(state: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const nested = state[key];
  const out: Record<string, unknown> = nested && typeof nested === "object" && !Array.isArray(nested) ? { ...(nested as Json) } : {};
  let any = Object.keys(out).length > 0 || nested !== undefined;
  const prefix = key + "-";
  for (const [k, v] of Object.entries(state)) {
    if (k.startsWith(prefix)) {
      out[k.slice(prefix.length)] = v;
      any = true;
    }
  }
  return any ? out : undefined;
}

function stateAt(state: Json, key: string): unknown {
  const path = key.split("-");
  const name = path.pop()!;
  return path.reduce<Json | undefined>((level, step) => level && nestedStateOf(level, step), state)?.[name];
}

function lay(state: Json, key: string, value: unknown): void {
  for (const other of Object.keys(state)) if (other !== key && other.replaceAll(".", "-") === key) delete state[other];
  const dash = key.indexOf("-");
  if (dash < 0) {
    state[key] = value;
    return;
  }
  const inner = { ...(nestedStateOf(state, key.slice(0, dash)) ?? {}) };
  lay(inner, key.slice(dash + 1), value);
  state[key.slice(0, dash)] = inner;
}

const at = (page: object, key: string): unknown => key.split("-").reduce<unknown>((value, step) => (value as Json | null | undefined)?.[step], page);

function canonical(value: unknown): string {
  if (value === null || value === undefined) return "";
  return value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
}

function short(value: unknown): unknown {
  if (typeof value === "string" ? value.length <= 100 : typeof value !== "object" || value === null) return value;
  return DIGEST + createHash("sha256").update(canonical(value)).digest("hex");
}
