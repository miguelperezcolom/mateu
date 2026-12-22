package io.mateu.uidl.audit;

import io.mateu.uidl.annotations.Experimental;
import java.time.Instant;

/**
 * One answer of step-up verification ({@code @StepUp}) — confirmed, refused, locked out, enrolled —
 * as {@link StepUpAuditListener}s hear it. Never carries what was typed.
 *
 * @param at when
 * @param outcome what happened
 * @param caller who was asking (the signed-in user's name)
 * @param approver who approved: the caller themselves, or — a supervisor override — the approver's
 *     user id; null unless the outcome is {@link Outcome#confirmed} or {@link Outcome#enrolled} (a
 *     refused override never records the user id typed: it may be a password typed in the wrong
 *     field)
 * @param actionId the action waiting for the confirmation
 * @param method the verifier's method ({@code totp}, {@code supervisor-pin}, {@code oidc}…)
 * @param input the verifier's kind of answer ({@code code}, {@code password}, {@code credentials},
 *     {@code redirect}…)
 */
@Experimental("Step-up verifiers (3.4)")
public record StepUpAuditEvent(
    Instant at,
    Outcome outcome,
    String caller,
    String approver,
    String actionId,
    String method,
    String input) {

  /** What a step-up attempt came to. */
  public enum Outcome {
    /** The answer confirmed it: a proof was issued. */
    confirmed,
    /** A first code confirmed a new authenticator: enrolled (and confirmed). */
    enrolled,
    /** The answer confirmed nothing (wrong code / PIN, unknown user, no authority). */
    refused,
    /** A supervisor override named the caller themselves. */
    selfApproval,
    /** The caller ran out of attempts in the window. */
    rateLimited,
    /** The approver's user id is locked out after repeated failures. */
    lockedOut
  }
}
