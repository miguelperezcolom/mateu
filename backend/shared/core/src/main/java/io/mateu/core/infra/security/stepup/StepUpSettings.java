package io.mateu.core.infra.security.stepup;

import io.mateu.core.infra.MateuSettings;

/**
 * The settings of step-up verification ({@code mateu.step-up.*}), read through {@link
 * MateuSettings} (system property, the framework's configuration, the environment variable).
 */
public final class StepUpSettings {

  /** The method a {@code @StepUp} naming none uses; unset: the first registered verifier. */
  public static final String DEFAULT_METHOD = "mateu.step-up.default-method";

  /** The key the secrets kept in a {@code StepUpSecretRepository} are encrypted with. */
  public static final String SECRET_STORE_KEY = "mateu.step-up.secret-store-key";

  /** The issuer authenticator apps show next to the account (default {@code Mateu}). */
  public static final String TOTP_ISSUER = "mateu.step-up.totp.issuer";

  /** Steps of 30 s accepted either side of now (clock drift), 0–10, default 1. */
  public static final String TOTP_SKEW_STEPS = "mateu.step-up.totp.skew-steps";

  /** Whether a caller with no authenticator yet enrols one at the prompt (default true). */
  public static final String TOTP_ENROL_ON_FIRST_USE = "mateu.step-up.totp.enrol-on-first-use";

  /** Failures against one approver user id before it is locked out (default 5). */
  public static final String LOCKOUT_MAX_FAILURES = "mateu.step-up.lockout.max-failures";

  /** How long a locked-out user id stays locked, in minutes (default 15). */
  public static final String LOCKOUT_MINUTES = "mateu.step-up.lockout.minutes";

  private StepUpSettings() {}

  static String defaultMethod() {
    return MateuSettings.get(DEFAULT_METHOD);
  }

  static String issuer() {
    var value = MateuSettings.get(TOTP_ISSUER);
    return value == null ? "Mateu" : value;
  }

  static int skewSteps() {
    return Math.max(0, Math.min(10, integer(TOTP_SKEW_STEPS, 1)));
  }

  static boolean enrolOnFirstUse() {
    var value = MateuSettings.get(TOTP_ENROL_ON_FIRST_USE);
    return value == null || Boolean.parseBoolean(value);
  }

  static int lockoutMaxFailures() {
    return Math.max(1, integer(LOCKOUT_MAX_FAILURES, 5));
  }

  static long lockoutSeconds() {
    return Math.max(1, integer(LOCKOUT_MINUTES, 15)) * 60L;
  }

  static String get(String key) {
    return MateuSettings.get(key);
  }

  static int integer(String key, int fallback) {
    var value = MateuSettings.get(key);
    if (value == null) {
      return fallback;
    }
    try {
      return Integer.parseInt(value.trim());
    } catch (NumberFormatException e) {
      return fallback;
    }
  }
}
