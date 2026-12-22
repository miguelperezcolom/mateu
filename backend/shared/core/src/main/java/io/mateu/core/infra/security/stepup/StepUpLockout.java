package io.mateu.core.infra.security.stepup;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Lock-out of an APPROVER's user id after repeated failed supervisor overrides — whoever the
 * callers were: the configured number of failures ({@value StepUpSettings#LOCKOUT_MAX_FAILURES},
 * default 5) within the lock-out period lock the id for the configured minutes ({@value
 * StepUpSettings#LOCKOUT_MINUTES}, default 15). On top of the per-caller attempt limit: it stops a
 * PIN being guessed from several sessions. Keyed by the typed id (hashed), existing or not —
 * locking reveals nothing about which ids exist. In memory, per instance.
 */
final class StepUpLockout {

  private static final Map<String, Deque<Long>> FAILURES =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Deque<Long>> eldest) {
              return size() > 10_000;
            }
          });

  private StepUpLockout() {}

  static boolean locked(String userId) {
    var key = key(userId);
    var now = StepUpTokens.now();
    synchronized (FAILURES) {
      var times = FAILURES.get(key);
      if (times == null) {
        return false;
      }
      times.removeIf(t -> t < now - StepUpSettings.lockoutSeconds());
      return times.size() >= StepUpSettings.lockoutMaxFailures();
    }
  }

  static void failed(String userId) {
    var now = StepUpTokens.now();
    synchronized (FAILURES) {
      FAILURES.computeIfAbsent(key(userId), k -> new ArrayDeque<>()).add(now);
    }
  }

  static void succeeded(String userId) {
    FAILURES.remove(key(userId));
  }

  private static String key(String userId) {
    return StepUpTokens.sha256("approver|" + StepUpSecretVault.normal(userId));
  }

  static void reset() {
    FAILURES.clear();
  }
}
