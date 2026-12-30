// Step-up authentication (Java's @StepUp / StepUpProvider / TotpSecrets). An action decorated `@stepUp()` asks the user
// to confirm who they are right before it runs: the server holds it until the request carries a PROOF it issued itself
// (short-lived, single-use, bound to the caller, the view, the action and the payload). Without one it answers a
// `StepUpRequired` command; the renderer asks, sends the answer to `_step-up-verify` and repeats the request with the
// proof in the `X-Mateu-Step-Up` header.
import { mark } from "./meta.js";
import type { CallerIdentity } from "../core/request.js";

export interface StepUpOptions {
  /** How long a proof lasts, an ISO-8601 duration (default "PT5M"). */
  maxAge?: string;
  /** The provider's id; empty = the app's first provider. */
  method?: string;
  /** On a class: the actions that need it (save, create, delete, a method's name…). */
  actions?: string[];
}

export type StepUpInput = "code" | "password" | "text";

/** A way for the user to confirm who they are (`stepUpProviders`). Mateu issues and checks the challenge and the proof;
 *  the provider only checks what the user typed. Mateu ships TOTP (`totpSecrets`). */
export interface StepUpProvider {
  /** The id `@stepUp({ method })` names, e.g. "totp". */
  readonly method: string;
  readonly input?: StepUpInput;
  /** The text above the field; none = the renderer's own. */
  prompt?(caller: CallerIdentity): string | null | undefined;
  verify(response: string, caller: CallerIdentity): boolean | Promise<boolean>;
}

/** The app's store of TOTP secrets (Base32): with one, the built-in `totp` provider is on. */
export interface TotpSecrets {
  secretFor(caller: CallerIdentity): string | null | undefined | Promise<string | null | undefined>;
}

/**
 * On a method: the action asks for step-up. On a class: the actions named in `actions`. It holds the action the user
 * asks for, before any of it runs; a method called from another one is NOT held.
 */
export function stepUp(options: StepUpOptions = {}) {
  const policy = { maxAge: options.maxAge || "PT5M", method: options.method || "", actions: [...(options.actions ?? [])] };
  return (_value: unknown, context: DecoratorContext): void => {
    if (context.kind === "class" && !policy.actions.length) throw new Error(`@stepUp on ${String(context.name)}: name the actions that need it (actions: [...])`);
    if (context.kind !== "class" && context.kind !== "method") throw new Error("@stepUp goes on a method or a class");
    mark(context, { stepUp: policy });
  };
}
