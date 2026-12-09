// The audit hook — TypeScript analogues of Java's io.mateu.uidl.audit.* (Python mateu_ui.uidl.audit,
// .NET IActionAuditListener). EXPERIMENTAL. Mateu ships UI only: it says what happened; where the
// trail is kept is the application's.
import type { CallerIdentity } from "../core/request.js";

/** How a Mateu request ended: the `mateu.outcome` of its span and metrics, and what a listener hears. */
export type ActionOutcome = "ok" | "user_error" | "forbidden" | "not_found" | "error";

/**
 * One Mateu request, as an audit trail needs it: who did what, on which records, when and how it
 * ended. Never field values, component state or action parameters.
 */
export interface ActionAuditEvent {
  /** The identity the host framework authenticated (null = anonymous). */
  caller: CallerIdentity | null;
  route: string;
  actionId: string;
  /** The view class the request resolved to, else the server-side type the client named. */
  view: string | null;
  /** The records the action acted on when the CRUD knows them (save, create, delete, update-row). */
  recordIds: string[];
  at: Date;
  durationMillis: number;
  outcome: ActionOutcome;
  correlationId: string | null;
  /** The reference the user was shown for an `error` outcome. */
  errorReference: string | null;
  /** Whether the action is Mateu's own plumbing (its id starts with `_`). */
  reservedAction: boolean;
}

/**
 * Hears every Mateu request once it has ended. Pass any number as `auditListeners`; each hears the
 * same event. A listener that throws does not fail the request: Mateu logs it once per listener
 * class and goes on. Keep it quick.
 */
export interface ActionAuditListener {
  onAction(event: ActionAuditEvent): void;
}
