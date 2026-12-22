package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/**
 * Who a user is, by the id typed in a SUPERVISOR OVERRIDE prompt: the identity Mateu checks the
 * {@code @StepUp} roles / permissions against once the approver's secret (their PIN, their
 * authenticator code) matched. Supply it as a bean — an LDAP lookup, your users table, Keycloak's
 * admin API.
 *
 * <p>With {@link StepUpPins} it activates the {@code supervisor-pin} verifier; with a {@link
 * StepUpSecretRepository}, {@code supervisor-totp}.
 */
@Experimental("Step-up verifiers (3.4)")
@FunctionalInterface
public interface StepUpDirectory {

  /**
   * The user's identity (their name as the app knows them, their roles and permissions), or null
   * when there is no such user (or they may approve nothing: disabled, locked…).
   */
  CallerIdentity find(String userId);
}
