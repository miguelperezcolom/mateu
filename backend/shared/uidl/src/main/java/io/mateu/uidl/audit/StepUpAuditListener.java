package io.mateu.uidl.audit;

import io.mateu.uidl.annotations.Experimental;

/**
 * Hears every answer of step-up verification — approvals and failures: who asked, when, for which
 * action, with which verifier, and who approved. Register any number of beans of this type. A
 * listener that throws does not change the answer (Mateu logs it and goes on). The action that runs
 * afterwards is heard by {@link ActionAuditListener} too, with its {@code approval()}.
 */
@Experimental("Step-up verifiers (3.4)")
@FunctionalInterface
public interface StepUpAuditListener {

  void onStepUp(StepUpAuditEvent event);
}
