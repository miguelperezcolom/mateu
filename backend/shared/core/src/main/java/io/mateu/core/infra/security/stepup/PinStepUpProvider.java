package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpDirectory;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpPins;
import io.mateu.uidl.security.StepUpProvider;

/**
 * PIN verifiers over the app's {@link StepUpPins} (hashed, PBKDF2): {@value #METHOD} — the caller's
 * own PIN — and {@value #OVERRIDE_METHOD} — another user's id + PIN (a supervisor override; who
 * they are comes from the {@link StepUpDirectory}). Compared in constant time; an unknown user
 * costs the same hash as a known one. Attempts are limited per caller, and an approver id is locked
 * out after repeated failures (by {@code StepUpVerifyActionRunner}).
 */
public final class PinStepUpProvider implements StepUpProvider {

  public static final String METHOD = "pin";
  public static final String OVERRIDE_METHOD = "supervisor-pin";

  private final StepUpPins pins;
  private final StepUpDirectory directory;

  /** The caller's own PIN. */
  public PinStepUpProvider(StepUpPins pins) {
    this.pins = pins;
    this.directory = null;
  }

  /** Another user's id + PIN (a supervisor override). */
  public PinStepUpProvider(StepUpPins pins, StepUpDirectory directory) {
    this.pins = pins;
    this.directory = directory;
  }

  @Override
  public String method() {
    return directory == null ? METHOD : OVERRIDE_METHOD;
  }

  @Override
  public StepUpInput input() {
    return directory == null ? StepUpInput.password : StepUpInput.credentials;
  }

  @Override
  public CallerIdentity approve(
      String userId, String secret, CallerIdentity caller, HttpRequest httpRequest) {
    var who = directory == null ? caller.name() : userId;
    if (who == null || who.isBlank()) {
      return null;
    }
    var hash = pins.pinHashFor(who);
    var matched = StepUpPins.matches(hash != null ? hash : StepUpPins.unknownUserHash(), secret);
    if (!matched || hash == null) {
      return null;
    }
    return directory == null ? caller : directory.find(who);
  }
}
