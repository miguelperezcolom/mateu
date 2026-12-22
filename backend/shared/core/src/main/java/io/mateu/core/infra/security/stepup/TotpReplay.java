package io.mateu.core.infra.security.stepup;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Replay protection of TOTP codes: per user (hashed), the last step whose code was accepted — a
 * code, or an older one, is refused afterwards, so a code seen over the shoulder cannot be reused
 * within its window. In memory, bounded; per instance (behind a load balancer the window a code
 * could be replayed on ANOTHER instance is its 30–90 seconds, and the proof itself stays single
 * use).
 */
final class TotpReplay {

  private static final Map<String, Long> LAST_STEP =
      Collections.synchronizedMap(
          new LinkedHashMap<>(64, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
              return size() > 10_000;
            }
          });

  private TotpReplay() {}

  /** Whether {@code step} is newer than the last accepted for {@code who}; if so, remembers it. */
  static boolean accept(String who, long step) {
    var key = StepUpTokens.sha256(who);
    synchronized (LAST_STEP) {
      var last = LAST_STEP.get(key);
      if (last != null && step <= last) {
        return false;
      }
      LAST_STEP.put(key, step);
      return true;
    }
  }

  static void reset() {
    LAST_STEP.clear();
  }
}
