package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/** What the user types to confirm who they are: drives the field the renderer shows. */
@Experimental("Step-up authentication (3.0)")
public enum StepUpInput {
  /** A one-time code (numeric keypad, autocomplete one-time-code). */
  code,
  /** A password (masked). */
  password,
  /** Free text. */
  text,
  /**
   * ANOTHER user's id and secret (a PIN, a password): a supervisor override. Two fields — the user
   * (never pre-filled, autocomplete off) and the secret (masked, never offered by the caller's
   * password manager). The provider implements {@link StepUpProvider#approve} and answers who
   * approved; Mateu refuses the caller themselves and, when {@code @StepUp} names {@code roles} /
   * {@code permissions}, an approver who holds none of them. (3.4)
   */
  credentials,
  /**
   * Nothing typed here: the user confirms at their IDENTITY PROVIDER — the renderer opens {@code
   * StepUpChallengeDto#url} (an OIDC re-authentication with {@code max_age} / {@code acr_values})
   * in a popup and sends back what the provider's callback hands it. (3.4)
   */
  redirect
}
