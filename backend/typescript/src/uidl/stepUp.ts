// Step-up authentication (Java's @StepUp / StepUpProvider / TotpSecrets). An action decorated `@stepUp()` asks the user
// to confirm who they are right before it runs: the server holds it until the request carries a PROOF it issued itself
// (short-lived, single-use, bound to the caller, the view, the action and the payload). Without one it answers a
// `StepUpRequired` command; the renderer asks, sends the answer to `_step-up-verify` and repeats the request with the
// proof in the `X-Mateu-Step-Up` header.
import { mark } from "./meta.js";
import { requireStepUp } from "../core/stepUp.js";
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

/** On a method: the action asks for step-up. On a class: the actions named in `actions`. */
export function stepUp(options: StepUpOptions = {}) {
  const policy = { maxAge: options.maxAge || "PT5M", method: options.method || "", actions: [...(options.actions ?? [])] };
  return <V>(value: V, context: DecoratorContext): V => {
    if (context.kind === "class") {
      if (!policy.actions.length) throw new Error(`@stepUp on ${String(context.name)}: name the actions that need it (actions: [...])`);
      mark(context, { stepUp: policy });
      return value;
    }
    if (context.kind !== "method") throw new Error("@stepUp goes on a method or a class");
    const method = value as (this: unknown, ...args: unknown[]) => unknown;
    // the method holds itself: however the framework comes to call it, the proof is asked for first
    const held = function (this: unknown, ...args: unknown[]) {
      requireStepUp(policy);
      return method.apply(this, args);
    };
    Object.defineProperties(held, { name: { value: method.name }, length: { value: method.length } });
    mark(context, { stepUp: policy });
    return held as V;
  };
}
