package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;
import java.time.Instant;

/**
 * Who confirmed a {@link io.mateu.uidl.annotations.StepUp} action, and how: the caller themselves
 * (a one-time code, their password) or — a SUPERVISOR OVERRIDE ({@link StepUpInput#credentials}) —
 * another user who typed their own id and secret at the caller's screen.
 *
 * <p>The action receives it as a parameter ({@code void overridePrice(StepUpApproval approval)},
 * bound like {@code HttpRequest}; null when the action ran without a confirmation because the
 * caller held the authority {@code @StepUp} names), and every {@code ActionAuditListener} hears it
 * in {@code ActionAuditEvent#approval()}. It never carries the secret that was typed.
 *
 * @param userId who approved: the user id typed in the prompt for an override, else the caller's
 *     name
 * @param name the approver's name as their provider knows it ({@link CallerIdentity#name()})
 * @param method the provider's method ({@code totp}, {@code supervisor}…)
 * @param at when the approval was given
 * @param override whether the approver is another user than the caller (a supervisor override)
 */
@Experimental("Supervisor override (3.4)")
public record StepUpApproval(
    String userId, String name, String method, Instant at, boolean override) {}
