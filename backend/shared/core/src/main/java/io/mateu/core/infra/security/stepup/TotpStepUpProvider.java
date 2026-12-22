package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.audit.StepUpAuditEvent;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpEnrolment;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import io.mateu.uidl.security.StepUpSecretRepository;
import io.mateu.uidl.security.TotpSecrets;

/**
 * Mateu's reference {@link StepUpProvider}: a code from an authenticator app (RFC 6238), checked
 * against the caller's secret — the app's {@link TotpSecrets}, or (3.4) Mateu's own store over the
 * app's {@link StepUpSecretRepository}, encrypted at rest, where a caller with no authenticator yet
 * ENROLS one at the prompt: the challenge carries the {@code otpauth://} URI (the renderer draws
 * the QR code) and the first code confirms it. A code is accepted once per user (a code seen over
 * the shoulder cannot be reused within its window); the window is {@value
 * StepUpSettings#TOTP_SKEW_STEPS} steps either side.
 *
 * <p>Enrolment at the prompt is TRUST ON FIRST USE: whoever holds the session when the user has no
 * authenticator yet sets one up. Turn it off ({@value StepUpSettings#TOTP_ENROL_ON_FIRST_USE} =
 * false) when users enrol somewhere stronger (your own page, after a full sign-in).
 */
public final class TotpStepUpProvider implements StepUpProvider {

  public static final String METHOD = "totp";

  private final TotpSecrets secrets;
  private final StepUpSecretVault vault;

  /** Over the app's own secrets (no enrolment). */
  public TotpStepUpProvider(TotpSecrets secrets) {
    this.secrets = secrets;
    this.vault = null;
  }

  /** Over Mateu's encrypted store, with enrolment on first use. (3.4) */
  public TotpStepUpProvider(StepUpSecretRepository repository) {
    this.secrets = null;
    this.vault = new StepUpSecretVault(repository);
  }

  @Override
  public String method() {
    return METHOD;
  }

  @Override
  public StepUpInput input() {
    return StepUpInput.code;
  }

  @Override
  public int digits() {
    return Totp.DIGITS;
  }

  @Override
  public String prompt(CallerIdentity caller, HttpRequest httpRequest) {
    return null;
  }

  @Override
  public StepUpEnrolment enrolment(CallerIdentity caller, HttpRequest httpRequest) {
    if (vault == null || !vault.usable() || !StepUpSettings.enrolOnFirstUse()) {
      return null;
    }
    var user = caller.name();
    if (vault.confirmed(user) != null) {
      return null;
    }
    // the same pending secret while the user is scanning it (a retried action redraws the same QR)
    var secret = vault.pending(user);
    if (secret == null) {
      secret = vault.startEnrolment(user);
    }
    return new StepUpEnrolment(Totp.otpauthUri(StepUpSettings.issuer(), user, secret), secret);
  }

  @Override
  public boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest) {
    if (vault == null) {
      var step =
          Totp.matchingStep(
              secrets.secretFor(caller), response, StepUpTokens.now(), StepUpSettings.skewSteps());
      return step >= 0
          && TotpReplay.accept(
              io.mateu.core.infra.idempotency.IdempotencyKeys.caller(caller), step);
    }
    if (!vault.usable()) {
      return false;
    }
    var user = caller.name();
    var secret = vault.confirmed(user);
    if (secret != null) {
      return accepts(secret, user, response);
    }
    var pending = StepUpSettings.enrolOnFirstUse() ? vault.pending(user) : null;
    if (pending != null && accepts(pending, user, response)) {
      vault.confirm(user, pending);
      StepUpAudit.publish(
          StepUpAuditEvent.Outcome.enrolled,
          user,
          user,
          StepUpAudit.currentAction(httpRequest),
          METHOD,
          StepUpInput.code.name());
      return true;
    }
    return false;
  }

  /** Whether {@code response} is a fresh code of {@code secret} for {@code user}. */
  static boolean accepts(String secret, String user, String response) {
    var step = Totp.matchingStep(secret, response, StepUpTokens.now(), StepUpSettings.skewSteps());
    return step >= 0 && TotpReplay.accept("totp|" + StepUpSecretVault.normal(user), step);
  }

  /** Forgets the accepted codes (tests). */
  static void reset() {
    TotpReplay.reset();
  }
}
