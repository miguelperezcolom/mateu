package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpDirectory;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import io.mateu.uidl.security.StepUpSecretRepository;

/**
 * Supervisor override with an AUTHENTICATOR APP ({@value #METHOD}): another user types their id and
 * the current code of their authenticator at the caller's screen; Mateu checks the code against
 * THEIR secret in the same encrypted store the {@code totp} verifier enrols into, and asks the
 * {@link StepUpDirectory} who they are (Mateu then checks the {@code @StepUp} roles / permissions).
 * Their password never travels; a code is accepted once.
 *
 * <p>The IdP-friendly override: an OIDC re-authentication would sign the SUPERVISOR into the
 * clerk's browser (see the step-up docs), so the supervisor's second factor is checked server-side
 * instead.
 */
public final class TotpOverrideStepUpProvider implements StepUpProvider {

  public static final String METHOD = "supervisor-totp";

  private final StepUpSecretVault vault;
  private final StepUpDirectory directory;

  public TotpOverrideStepUpProvider(StepUpSecretRepository repository, StepUpDirectory directory) {
    this.vault = new StepUpSecretVault(repository);
    this.directory = directory;
  }

  @Override
  public String method() {
    return METHOD;
  }

  @Override
  public StepUpInput input() {
    return StepUpInput.credentials;
  }

  @Override
  public int digits() {
    return Totp.DIGITS;
  }

  @Override
  public CallerIdentity approve(
      String userId, String secret, CallerIdentity caller, HttpRequest httpRequest) {
    if (userId == null || !vault.usable()) {
      return null;
    }
    var stored = vault.confirmed(userId);
    // unknown user and wrong code take the same path: compare against a throwaway secret
    var matched =
        TotpStepUpProvider.accepts(stored != null ? stored : Totp.newSecret(), userId, secret);
    if (!matched || stored == null) {
      return null;
    }
    return directory.find(userId);
  }
}
