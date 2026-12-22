package io.mateu.core.infra.security.stepup;

import io.mateu.uidl.audit.StepUpAuditEvent;
import io.mateu.uidl.audit.StepUpAuditListener;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * Hands every step-up answer to the app's {@link StepUpAuditListener}s (and logs it, at INFO for
 * approvals, WARN for lock-outs and rate limits). Never anything typed: a refused override records
 * no user id.
 */
@Slf4j
public final class StepUpAudit {

  /** The request attribute holding the action a {@code _step-up-verify} confirms. */
  static final String ACTION_ATTRIBUTE = "mateu.stepUp.actionId";

  private static final Set<Class<?>> FAILED = ConcurrentHashMap.newKeySet();

  private StepUpAudit() {}

  static void publish(
      StepUpAuditEvent.Outcome outcome,
      String caller,
      String approver,
      String actionId,
      String method,
      String input) {
    var event =
        new StepUpAuditEvent(Instant.now(), outcome, caller, approver, actionId, method, input);
    switch (outcome) {
      case confirmed, enrolled ->
          log.info(
              "Step-up {} for action {} (method {}), approver {}",
              outcome,
              actionId,
              method,
              approver);
      case rateLimited, lockedOut ->
          log.warn("Step-up {} for action {} (method {})", outcome, actionId, method);
      default -> log.info("Step-up {} for action {} (method {})", outcome, actionId, method);
    }
    for (var listener : listeners()) {
      try {
        listener.onStepUp(event);
      } catch (RuntimeException | LinkageError e) {
        if (FAILED.add(listener.getClass())) {
          log.warn(
              "StepUpAuditListener {} failed (logged once; later failures at DEBUG): {}",
              listener.getClass().getName(),
              e.toString(),
              e);
        } else {
          log.debug("StepUpAuditListener {} failed: {}", listener.getClass().getName(), e);
        }
      }
    }
  }

  static String currentAction(HttpRequest httpRequest) {
    try {
      return httpRequest != null && httpRequest.getAttribute(ACTION_ATTRIBUTE) instanceof String s
          ? s
          : null;
    } catch (RuntimeException noAttributes) {
      return null;
    }
  }

  static Collection<StepUpAuditListener> listeners() {
    if (!MateuBeanProvider.isInitialized()) {
      return List.of();
    }
    try {
      var found = MateuBeanProvider.getSingletonBeans(StepUpAuditListener.class);
      return found != null ? found : List.of();
    } catch (RuntimeException noContainer) {
      return List.of();
    }
  }
}
