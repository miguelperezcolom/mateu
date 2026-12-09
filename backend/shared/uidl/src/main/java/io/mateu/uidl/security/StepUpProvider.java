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
   */
  boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest);
}
