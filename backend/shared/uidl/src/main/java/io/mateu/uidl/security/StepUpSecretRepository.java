package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/**
 * Where Mateu keeps the per-user secrets of its step-up verifiers (the TOTP secrets of
 * authenticator apps, an enrolment waiting for its confirmation code): a plain key–value store the
 * app supplies as a bean — a table, a column of its users, a vault.
 *
 * <p>The values Mateu hands over are ALREADY ENCRYPTED (AES-256-GCM, bound to the key they are
 * stored under) with the key {@code mateu.step-up.secret-store-key}: the repository stores opaque
 * text and never sees a secret. Keys look like {@code totp:<user id>}; values fit in 512
 * characters.
 *
 * <p>Supplying one activates the {@code totp} verifier (with enrolment) and — with a {@link
 * StepUpDirectory} — {@code supervisor-totp}. {@link InMemoryStepUpSecretRepository} is the demo
 * one (forgets everything on restart).
 */
@Experimental("Step-up verifiers (3.4)")
public interface StepUpSecretRepository {

  /** The value stored under {@code key}, or null. */
  String load(String key);

  /** Stores {@code value} under {@code key}, replacing what was there. */
  void save(String key, String value);

  /** Forgets {@code key} (nothing happens when it is not there). */
  void delete(String key);
}
