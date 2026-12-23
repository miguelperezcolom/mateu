// What a page says of the fields its user cannot edit, for what the server does on its behalf.
//
// A proxied REST source (`${state.bookingId}` in its url, headers or body) and the re-check of an action's
// `enabledWhen` read the state of the request. For a field the user cannot edit, or the page's address
// names, that state is not the request's to say: `checked` answers it as the page does — its address, else
// what this server signed when it drew the page (`signed`), else the page built anew with nothing from the
// request. A page that says something else with no signature (one opened before this version, or a made-up
// request) is refused: the user reloads it.
//
// Which fields those are is what the page is drawn with (editableNow.ts). When its code decides, the server's
// page (its address, the caller, what is signed) says what can be edited; that is taken from the request, and
// it is asked again with it, until nothing changes. A value stays only if its field can be edited in the end;
// what does not settle, or fails, is locked.
import { createHash, timingSafeEqual } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { UserFacingException } from "../uidl/messages.js";
import { lookOf } from "./actionEnablement.js";
import { byCode, locks, unseen } from "./editableNow.js";
import { methodMarkers } from "./reflection.js";
import { normalizeRoute, typeName } from "./registry.js";
import { currentRequest, withOverride, type RunActionRq } from "./request.js";
import { mountOf } from "./routedTabs.js";
import { isOrchestrator } from "./subresources.js";
import type { SyncHandler } from "./sync.js";
import { callerHash, Uploads } from "./uploads.js";

export const PAGE_SEAL = "_pageSeal";
const TTL = 8 * 3600_000;
const DIGEST = "#sha256:";
/** How many times a page is asked what can be edited of it before what still changes counts as locked. */
const ROUNDS = 5;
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
  if (stored) {
    const mapper = currentRequest().pageValues!.mapper;
    for (const [key, locked] of withOverride({ crudMode: "edit" }, () => locks(mapper, stored.constructor as Function, stored))) if (locked || whole) lay(out, key, at(stored, key));
  }
  return out;
}

/** `state` without what this request's caller may not see: for a text they are shown. */
export function seen(state: Json): Json {
  const values = currentRequest().pageValues;
  if (!values) return state;
  const out = { ...state };
  for (const cls of [values.cls(), values.record?.stored?.constructor as Function | undefined])
    if (cls) for (const key of unseen(values.mapper, cls)) lay(out, key, undefined);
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

  /** What can be edited of the page, once asked: its code is not run again for it. */
  private now?: Map<string, boolean>;

  constructor(private readonly handler: SyncHandler, private rq: RunActionRq) {}

  get mapper(): SyncHandler["mapper"] {
    return this.handler.mapper;
  }

  /** The page of this request; undefined for a list, or a page with no class. */
  cls(): Function | undefined {
    const cls = this.handler.registry.resolve(this.rq.serverSideType, this.rq.route);
    return cls && !isOrchestrator(cls) ? cls : undefined;
  }

  /** The request, with what the server signed in the fields the page's code has locked since: what was typed
   *  in one while it could be edited is not of the page any more. */
  settled(): RunActionRq {
    const cls = this.cls();
    const opened = cls && byCode(cls) ? this.open(cls) : undefined;
    if (!cls || !opened) return this.rq;
    const [address, declared, state] = [this.address(), locks(this.mapper, cls), { ...(this.rq.componentState ?? {}) }];
    this.now = this.asked(cls, address, opened.values, declared);
    for (const [key, locked] of this.now)
      if (locked && !declared.get(key) && !(key in address) && (stateAt(state, key) ?? undefined) !== undefined) lay(state, key, this.own(opened.values, key));
    return (this.rq = { ...this.rq, componentState: state });
  }

  /** What the server signed of `key`: a long value, as the request says it while it is that one. */
  private own(values: Json, key: string): unknown {
    const value = values[key];
    if (!String(value).startsWith(DIGEST)) return value ?? undefined;
    const raw = stateAt(this.rq.componentState ?? {}, key);
    return canonical(short(raw)) === value ? raw : undefined;
  }

  /** What can be edited NOW, of a page whose code decides it: see the top of the file. */
  private asked(cls: Function, address: Json, values: Json, declared: Map<string, boolean>): Map<string, boolean> {
    const state = this.rq.componentState ?? {};
    const own: Json = {};
    const claims = new Map<string, unknown>();
    for (const [key, locked] of declared) {
      const value = key in address ? address[key] : this.own(values, key);
      if (value !== undefined && value !== null) own[key] = value;
      const raw = stateAt(state, key) ?? undefined;
      if (!locked && !(key in address) && raw !== undefined && canonical(raw) !== canonical(own[key])) claims.set(key, raw);
    }
    const can = (accepted: Set<string>): Set<string> => {
      const page = this.serversPage(cls, { ...own, ...Object.fromEntries([...accepted].map((key) => [key, claims.get(key)])) });
      const now = page && locks(this.mapper, cls, page);
      return new Set(now ? [...declared].filter(([key, locked]) => !locked && now.get(key) === false).map(([key]) => key) : []);
    };
    const same = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((key) => b.has(key));
    const barred = new Set<string>();
    let taken = new Set<string>();
    let before = taken;
    let editable = can(taken);
    let settled = false;
    for (let round = 0; round < ROUNDS; round++) {
      const now = new Set([...editable].filter((key) => claims.has(key)));
      if ((settled = same(now, taken))) break;
      [before, taken] = [taken, now];
      editable = can(taken);
    }
    if (!settled) {
      for (const key of claims.keys()) if (before.has(key) !== taken.has(key)) barred.add(key);
      for (let round = 0; round < ROUNDS && !settled; round++) {
        taken = new Set([...taken].filter((key) => !barred.has(key)));
        editable = can(taken);
        const shut = [...taken].filter((key) => !editable.has(key));
        for (const key of shut) barred.add(key);
        settled = !shut.length;
      }
      if (!settled) editable = new Set();
    }
    return new Map([...declared].map(([key, locked]) => [key, locked || !editable.has(key) || barred.has(key)]));
  }

  /** The page as the server builds it when it says `says` itself; undefined when it cannot. */
  private serversPage(cls: Function, says: Json): object | undefined {
    try {
      const state: Json = {};
      for (const [key, value] of Object.entries(says)) lay(state, key, value);
      const page = new (cls as new () => object)();
      withOverride({ serverSays: true }, () => this.handler.bindState(page, state));
      return page;
    } catch (e) {
      console.warn(`[mateu] ${typeName(cls)} could not be built to ask what can be edited of it:`, e); // whoever cannot say does not unlock
      return undefined;
    }
  }

  private address(): Json {
    const { rq, handler } = this;
    const match = handler.routes?.match(mountOf(handler.routes, rq.route, rq.serverSideType) ?? rq.route);
    return match ? { ...match.pathParams, ...((match.entry.fixedParams as Json | undefined) ?? {}) } : {};
  }

  says(): Json {
    return (this.known ??= this.pageSays());
  }

  private pageSays(): Json {
    const { rq } = this;
    const address = this.address();
    const cls = this.cls();
    if (!cls) return address;
    const opened = this.open(cls);
    const out: Json = {};
    let silent: object | undefined;
    let fields = locks(this.mapper, cls);
    if (byCode(cls)) {
      if (opened) fields = this.now ??= this.asked(cls, address, opened.values, fields);
      else if ([...fields].some(([key, locked]) => !locked && !(key in address) && (stateAt(rq.componentState ?? {}, key) ?? undefined) !== undefined)) throw new UserFacingException(RELOAD);
      else fields = new Map([...fields.keys()].map((key) => [key, true]));
    }
    for (const [key, locked] of fields) {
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
    const opened = this.open(cls);
    const before = opened?.values ?? {};
    // one whose code decides what can be edited says all it was drawn with: any of it may be locked next, and
    // a request of a page nobody signed says nothing new
    const code = byCode(cls);
    if (code && doubtful && !opened && this.cls() === cls) return component;
    const values: Json = {};
    for (const [key, locked] of locks(this.mapper, cls)) {
      const sent = stateAt(initial, key);
      if (sent === undefined) continue; // what the caller may not see is not in the state: nor in its signature
      const value = short(sent) ?? null;
      if ((locked || code) && (!doubtful || (key in before && canonical(before[key]) === canonical(value)))) values[key] = value;
    }
    if (!code && !Object.keys(values).length) return component;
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
  if (byCode(cls)) return true; // what its locks depend on
  if (((component["actions"] as Json[] | undefined) ?? []).some((a) => a["id"] === "__restfetch__")) return true;
  const proto = cls.prototype as { component?: unknown; appActions?: unknown };
  if (typeof proto.component === "function" || typeof proto.appActions === "function") return true;
  for (let p = cls.prototype as object | null; p && p !== Object.prototype; p = Object.getPrototypeOf(p) as object | null)
    if (Object.getOwnPropertyNames(p).map((name) => lookOf(methodMarkers(cls, name))).some((look) => !!look?.enabledWhen || !!look?.selection)) return true;
  return false;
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
