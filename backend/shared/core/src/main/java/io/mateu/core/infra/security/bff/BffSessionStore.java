package io.mateu.core.infra.security.bff;

/**
 * Where the server half of a {@code bff} sign-in lives. The default ({@link
 * InMemoryBffSessionStore}) keeps it in this JVM: enough for one instance. With several instances
 * behind a load balancer, declare a bean of this type backed by a shared store (Redis, a database
 * table) — otherwise a refresh that lands on another instance finds no session and the user signs
 * in again.
 *
 * <p>Handles arrive already hashed (SHA-256, base64url). Implementations should expire entries on
 * their own: pending logins after ten minutes, sessions at {@link BffSession#expiresAt()}.
 */
public interface BffSessionStore {

  /** Keeps a sign-in in progress under its {@code state}. */
  void savePending(String state, BffPendingLogin pending);

  /** Removes and returns the sign-in in progress under {@code state}, or null. */
  BffPendingLogin takePending(String state);

  /**
   * Stores (or replaces, by family id) a session. Afterwards {@link #byHandle} finds it by EVERY
   * handle the family has had — its current one and all it replaced — until it is deleted or
   * expires: a retired handle presented again is how a stolen copy is detected.
   */
  void save(BffSession session);

  /** The session that has (or had) the handle {@code handleHash}, or null. */
  BffSession byHandle(String handleHash);

  /** Forgets a session and its handles. */
  void delete(String familyId);
}
