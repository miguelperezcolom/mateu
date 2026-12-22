package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;

/**
 * A way for the user to confirm who they are before a {@link io.mateu.uidl.annotations.StepUp}
 * action runs. Register it as a bean of the app. Mateu issues and checks the challenge and the
 * proof; the provider only checks what the user typed.
 *
 * <p>Mateu ships one: TOTP (RFC 6238), active when the app supplies a {@link TotpSecrets} bean. A
 * password re-check, or an OIDC re-authentication with {@code max_age} / {@code acr_values}, is a
 * provider the app writes — Mateu does not verify tokens itself.
 *
 * <p>A SUPERVISOR OVERRIDE is a provider whose {@link #input()} is {@link StepUpInput#credentials}:
 * another user types their id and secret at the caller's screen, and the provider implements {@link
 * #approve} to say who they are. Mateu refuses the caller themselves, and an approver who holds
 * none of the {@code roles} / {@code permissions} the {@code @StepUp} names.
 */
@Experimental("Step-up authentication (3.0)")
public interface StepUpProvider {

  /** The id {@code @StepUp(method)} names, e.g. {@code totp}. */
  String method();

  /** What the user types. */
  default StepUpInput input() {
    return StepUpInput.code;
  }

  /** The text shown above the field. Null: the renderer's own wording for {@link #input()}. */
  default String prompt(CallerIdentity caller, HttpRequest httpRequest) {
    return null;
  }

  /**
   * Whether {@code response} confirms {@code caller}. Called only for a signed-in caller and a
   * challenge this server issued to them; failed attempts are rate-limited by Mateu.
   *
   * <p>A provider implementing {@link #approve} instead need not implement this one (it answers
   * false by default).
   */
  default boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest) {
    return false;
  }

  /**
   * Who approves — the approver's identity — or null when the answer approves nothing. Called only
   * for a signed-in caller and a challenge this server issued to them; failed attempts are
   * rate-limited by Mateu.
   *
   * <p>By default: {@link #verify} — the caller confirmed themselves, so the caller. A {@link
   * StepUpInput#credentials} provider overrides it: it looks {@code userId} up, checks {@code
   * secret} (a PIN, a password — compare in constant time, never log it) and answers THAT user's
   * identity: the name the app knows them by, their roles and permissions. Mateu then refuses the
   * caller themselves, and an approver holding none of the {@code roles} / {@code permissions} the
   * {@code @StepUp} names, and hands the action a {@link StepUpApproval}. Answer null whether the
   * user does not exist or the secret is wrong: the caller is told the same either way.
   *
   * @param userId the user id typed in the prompt; null unless {@link #input()} is {@code
   *     credentials}
   * @param secret what was typed in the secret field (the code, the password, the PIN)
   * @param caller who is asking (the clerk)
   */
  default CallerIdentity approve(
      String userId, String secret, CallerIdentity caller, HttpRequest httpRequest) {
    return verify(secret, caller, httpRequest) ? caller : null;
  }
}
