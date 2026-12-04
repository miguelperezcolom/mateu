package io.mateu.core.infra.security.stepup;

import io.mateu.dtos.StepUpChallengeDto;

/**
 * A {@code @StepUp} action reached the server without a valid proof: it did not run. The use case
 * answers it with a {@code StepUpRequired} command ({@link StepUpGate#answer}), never an error.
 */
public class StepUpRequiredException extends RuntimeException {

  private final transient StepUpChallengeDto challenge;

  public StepUpRequiredException(StepUpChallengeDto challenge) {
    super("Step-up authentication required for " + challenge.actionId(), null, false, false);
    this.challenge = challenge;
  }

  public StepUpChallengeDto challenge() {
    return challenge;
  }

  /** The exception in {@code error}'s cause chain, or null. */
  public static StepUpRequiredException find(Throwable error) {
    for (var t = error; t != null; t = t.getCause()) {
      if (t instanceof StepUpRequiredException found) {
        return found;
      }
      if (t.getCause() == t) {
        break;
      }
    }
    return null;
  }
}
