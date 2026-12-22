package io.mateu.core.infra.security.stepup;

/**
 * Resets the in-memory step-up state (attempts, lock-outs, used codes and proofs) between tests.
 */
public final class StepUpTestSupport {

  private StepUpTestSupport() {}

  public static void resetAll() {
    StepUpVerifyActionRunner.reset();
    StepUpGate.reset();
    TotpReplay.reset();
  }
}
