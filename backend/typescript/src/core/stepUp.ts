// The server half of step-up authentication (Java's StepUpGate / StepUpTokens / Totp, Python's step_up.py, same texts).
// Tokens are base64url(payload) "." base64url(HMAC-SHA256(secret, base64url(payload))), bound to the caller, the view,
// the action and the payload. The secret is `stepUpSecret` / MATEU_STEP_UP_SECRET, else random per process.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Json } from "../dtos/build.js";
import { MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import type { StepUpProvider, TotpSecrets } from "../uidl/stepUp.js";
import { classMarker } from "../uidl/meta.js";
import * as idempotency from "./idempotency.js";
import { currentRequest, withOverride, type CallerIdentity, type RunActionRq } from "./request.js";

export const HEADER = "X-Mateu-Step-Up";
export const VERIFY_ACTION = "_step-up-verify";
export const COMMAND = "StepUpRequired";
export const REQUIRED_TITLE = "Confirm it's you";
export const REQUIRED_TEXT = "This action needs you to confirm your identity first.";
export const UNAVAILABLE_TEXT = "This action needs you to confirm your identity, and the app offers no way to do it.";
export const EXPIRED = "This confirmation has expired. Try the action again.";
export const WRONG = "That did not confirm it's you. Try again.";
export const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const MAX_FAILURES = 5;
const WINDOW_SECONDS = 300;
const CHALLENGE_TTL_SECONDS = 300;

/** What a policy needs here: how long a proof lasts and whose it is. */
export interface Policy {
  maxAge: string;
  method: string;
}

export interface StepUpSettings {
  providers: StepUpProvider[];
  secret?: string;
  /** Seconds since the epoch (tests move it). */
  clock?: () => number;
}

/** Thrown where an action is held: NOT an Error, so that no error boundary makes an answer of its own of it. */
export class StepUpRequired {
  constructor(readonly challenge: Json) {}
}

/** What a held action of this request is checked against (`RequestContext.stepUp`). */
export interface StepUpRequest {
  rq: RunActionRq;
  settings: StepUpSettings;
  /** The methods whose proof this request has used: a host's save and its islands', or an action and its source, are
   *  one request with one proof. */
  confirmed: Set<string>;
}

const used = new Map<string, number>();
const failures = new Map<string, number[]>();
const RANDOM_SECRET = randomBytes(32);
let warned = false;

const now = (s: StepUpSettings) => (s.clock ? s.clock() : Math.floor(Date.now() / 1000));
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

// ── TOTP ──────────────────────────────────────────────────────────────────────────────────────

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(text: string): Buffer | undefined {
  const clean = text.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) return undefined;
    value = ((value << 5) | i) & 0xffffff;
    bits += 5;
    if (bits >= 8) out.push((value >>> (bits -= 8)) & 0xff);
  }
  return Buffer.from(out);
}

function codeAt(key: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigInt64BE(BigInt(step));
  // RFC 6238 is HMAC-SHA1: it is what authenticator apps compute
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** RFC 6238 code (6 digits, 30 s) of the step containing `epochSecond`. */
export function totpCode(secret: string, epochSecond: number): string {
  return codeAt(base32(secret)!, Math.floor(epochSecond / 30));
}

/** The step whose code was typed (now ± one), or -1. */
function matchingStep(secret: string | null | undefined, typed: string, epochSecond: number): number {
  const key = secret ? base32(secret) : undefined;
  const code = typed.replace(/\s/g, "");
  if (!key?.length || !/^\d{6}$/.test(code)) return -1;
  const step = Math.floor(epochSecond / 30);
  return [step - 1, step, step + 1].find((s) => equal(codeAt(key, s), code)) ?? -1;
}

/** Mateu's reference provider: a code from an authenticator app, accepted once per caller. */
export function totpProvider(secrets: TotpSecrets, clock?: () => number): StepUpProvider {
  const last = new Map<string, number>();
  return {
    method: "totp",
    input: "code",
    async verify(response, caller) {
      const step = matchingStep(await secrets.secretFor(caller), response, clock ? clock() : Math.floor(Date.now() / 1000));
      if (step < 0) return false;
      const who = sha256(idempotency.callerOf(caller));
      if ((last.get(who) ?? -1) >= step) return false;
      if (last.size > 10_000) last.clear();
      last.set(who, step);
      return true;
    },
  };
}

// ── tokens ────────────────────────────────────────────────────────────────────────────────────

interface Binding {
  caller: string;
  view: string;
  actionId: string;
  payload: string;
}

const enc = (text: string) => Buffer.from(text, "utf8").toString("base64url");
const dec = (text: string) => Buffer.from(text, "base64url").toString("utf8");

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

function key(s: StepUpSettings): string | Buffer {
  const configured = s.secret || process.env["MATEU_STEP_UP_SECRET"];
  if (configured?.trim()) return configured;
  if (!warned) {
    warned = true;
    console.warn("[mateu] MATEU_STEP_UP_SECRET is not set: step-up proofs are signed with a random key of this process (fine for one instance; every instance behind a load balancer must share one)");
  }
  return RANDOM_SECRET;
}

const signature = (s: StepUpSettings, body: string) => createHmac("sha256", key(s)).update(body, "ascii").digest("base64url");

function sign(s: StepUpSettings, parts: (string | number)[]): string {
  const body = enc(parts.join("|"));
  return body + "." + signature(s, body);
}

/** The parts of a token this server wrote. The signature is compared as TEXT: a proof is remembered as used by its
 *  text, and another spelling of the same bytes must not be accepted again. */
function open(s: StepUpSettings, token: string, kind: "c" | "p"): string[] | undefined {
  if (!token || token.length > 4096) return undefined;
  const [body, sig, ...rest] = token.split(".");
  if (!body || sig === undefined || rest.length || !equal(sig, signature(s, body))) return undefined;
  const parts = dec(body).split("|");
  return parts.length === 9 && parts[0] === "v1" && parts[1] === kind ? parts : undefined;
}

// ── the gate ──────────────────────────────────────────────────────────────────────────────────

function caller(): CallerIdentity | undefined {
  const identity = currentRequest().identity;
  return identity?.name && String(identity.name).trim() ? identity : undefined;
}

function binding(rq: RunActionRq): Binding {
  return {
    caller: sha256(idempotency.callerOf(currentRequest().identity)),
    view: sha256(idempotency.viewOf(rq.serverSideType, rq.route)),
    actionId: rq.actionId ?? "",
    payload: idempotency.fingerprintOf(rq.componentState, rq.parameters) ?? "",
  };
}

export function maxAgeSeconds(text: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(text.trim());
  const total = m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0;
  if (total >= 1) return Math.floor(total);
  console.warn(`[mateu] stepUp maxAge "${text}" is not a positive ISO-8601 duration: PT5M used`);
  return 300;
}

/** Holds what follows until the request carries a proof. With no request to ask through, it is refused. */
export function requireStepUp(policy: Policy): void {
  const g = currentRequest().stepUp;
  if (!g) throw new MateuForbiddenException("Forbidden: step-up is needed, and there is no request to ask the user through");
  const who = caller();
  if (!who) throw new MateuForbiddenException("Forbidden: @stepUp needs a signed-in caller");
  const provider = policy.method ? g.settings.providers.find((p) => p.method === policy.method) : g.settings.providers[0];
  if (!provider) {
    console.error(`[mateu] A @stepUp action was refused: no StepUpProvider${policy.method ? " for method " + policy.method : ""} is registered`);
    throw new UserFacingException(UNAVAILABLE_TEXT, REQUIRED_TITLE);
  }
  if (g.confirmed.has(provider.method)) return;
  const bound = binding(g.rq);
  const header = Object.entries(currentRequest().headers ?? {}).find(([name]) => name.toLowerCase() === HEADER.toLowerCase())?.[1]?.trim();
  if (header && consume(g.settings, header, provider.method, bound)) {
    g.confirmed.add(provider.method);
    return;
  }
  const challenge = sign(g.settings, ["v1", "c", enc(provider.method), maxAgeSeconds(policy.maxAge), bound.caller, bound.view, enc(bound.actionId), bound.payload, now(g.settings) + CHALLENGE_TTL_SECONDS]);
  throw new StepUpRequired({ challenge, method: provider.method, input: provider.input ?? "code", prompt: provider.prompt?.(who) ?? null, actionId: bound.actionId });
}

function consume(s: StepUpSettings, token: string, method: string, bound: Binding): boolean {
  const p = open(s, token, "p");
  if (!p) return false;
  const [, , m, who, view, actionId, payload, , expires] = p as [string, string, string, string, string, string, string, string, string];
  const at = now(s);
  if (Number(expires) < at || dec(m) !== method || who !== bound.caller || view !== bound.view || dec(actionId) !== bound.actionId || payload !== bound.payload) return false;
  for (const [id, until] of used) if (until < at) used.delete(id);
  const id = sha256("used|" + token);
  if (used.has(id)) return false;
  used.set(id, Number(expires));
  return true;
}

/** Holds an action when its method says `@stepUp`, or else when the class that owns it names it in `actions`. `names`:
 *  every name the action goes by (its id on the wire, its method's, what it really writes). */
export function holdForStepUp(owner: Function, markers: Record<string, unknown> | undefined, ...names: string[]): void {
  const own = policyOf(owner, markers, ...names);
  if (own) requireStepUp(own);
}

/** The step-up policy an action is under, if any. */
export function policyOf(owner: Function, markers: Record<string, unknown> | undefined, ...names: string[]): Policy | undefined {
  const own = markers?.["stepUp"] as Policy | undefined;
  if (own) return own;
  const ofClass = classMarker<Policy & { actions: string[] }>(owner, "stepUp");
  return ofClass && names.some((name) => ofClass.actions.includes(name)) ? ofClass : undefined;
}

/**
 * The ONE point every action passes right before it runs, after every other check (Java's ActionMethods.checkAccess):
 * first the step-up, so that a held action never claims its key, then the Idempotency-Key. Nothing of the action has
 * run or been stored yet. Only the action the request asks for is held: a method it calls is not.
 */
export function aboutToRun(owner: Function, markers: Record<string, unknown> | undefined, ...names: string[]): void {
  holdForStepUp(owner, markers, ...names);
  idempotency.checkpoint();
}

/** Runs `run` with what its actions' step-up is checked against. */
export function withStepUp<T>(rq: RunActionRq, settings: StepUpSettings, run: () => Promise<T>): Promise<T> {
  return withOverride({ stepUp: { rq, settings, confirmed: new Set() } }, run);
}

/** `_step-up-verify`: `{_stepUp: {proof}}` when the provider confirms the caller, `{error}` otherwise. */
export async function verifyStepUp(rq: RunActionRq, settings: StepUpSettings): Promise<Json> {
  const who = caller();
  if (!who) throw new MateuForbiddenException("Forbidden: _step-up-verify: the caller is not signed in");
  const parameters = rq.parameters ?? {};
  const at = now(settings);
  const c = typeof parameters["challenge"] === "string" ? open(settings, parameters["challenge"], "c") : undefined;
  const me = binding(rq).caller;
  if (!c || c[4] !== me || Number(c[8]) < at) return { error: EXPIRED };
  // the attempt is counted BEFORE the provider is asked, and given back only when it confirms
  if (failures.size > 10_000 && !failures.has(me)) failures.clear();
  const times = (failures.get(me) ?? []).filter((t) => t >= at - WINDOW_SECONDS);
  if (times.length >= MAX_FAILURES) return { error: TOO_MANY };
  failures.set(me, [...times, at]);
  const method = dec(c[2]!);
  const provider = settings.providers.find((p) => p.method === method);
  const response = parameters["response"];
  if (!provider || typeof response !== "string" || !response || response.length > 1024 || !(await provider.verify(response, who))) return { error: WRONG };
  const kept = failures.get(me);
  if (kept) {
    const i = kept.indexOf(at);
    if (i >= 0) kept.splice(i, 1);
    if (!kept.length) failures.delete(me);
  }
  console.info(`[mateu] Step-up confirmed for action ${dec(c[6]!)}`);
  return { proof: sign(settings, ["v1", "p", c[2]!, me, c[5]!, c[6]!, c[7]!, at, at + Math.max(1, Number(c[3]))]) };
}

/** Forgets used proofs and failures (tests). */
export function resetStepUp(): void {
  used.clear();
  failures.clear();
}
