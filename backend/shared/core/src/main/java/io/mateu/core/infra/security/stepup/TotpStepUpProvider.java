package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.security.CallerIdentity;
import io.mateu.uidl.security.StepUpInput;
import io.mateu.uidl.security.StepUpProvider;
import io.mateu.uidl.security.TotpSecrets;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Mateu's reference {@link StepUpProvider}: a code from an authenticator app (RFC 6238), checked
 * against the secret the app's {@link TotpSecrets} holds for the caller. A code is accepted once
 * per caller (a code seen over the shoulder cannot be reused within its 90 seconds).
 */
public final class TotpStepUpProvider implements StepUpProvider {

  public static final String METHOD = "totp";

  /** Last accepted step, by caller hash. Bounded. */
  private static final Map<String, Long> LAST_STEP =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
              return size() > 10_000;
            }
          });

  private final TotpSecrets secrets;

  public TotpStepUpProvider(TotpSecrets secrets) {
    this.secrets = secrets;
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
  public boolean verify(String response, CallerIdentity caller, HttpRequest httpRequest) {
    var step = Totp.matchingStep(secrets.secretFor(caller), response, StepUpTokens.now());
    if (step < 0) {
      return false;
    }
    var who = StepUpTokens.sha256(io.mateu.core.infra.idempotency.IdempotencyKeys.caller(caller));
    synchronized (LAST_STEP) {
      var last = LAST_STEP.get(who);
      if (last != null && step <= last) {
        return false;
      }
      LAST_STEP.put(who, step);
    }
    return true;
  }

  /** Forgets the accepted codes (tests). */
  static void reset() {
    LAST_STEP.clear();
  }
}
