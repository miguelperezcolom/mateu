package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/**
 * The app's store of TOTP secrets: supply one as a bean and Mateu's built-in {@code totp} step-up
 * provider (RFC 6238: SHA-1, 6 digits, 30-second steps, one step of drift) is active.
 */
@Experimental("Step-up authentication (3.0)")
public interface TotpSecrets {

  /** The caller's secret in Base32 (what authenticator apps enrol), or null when they have none. */
  String secretFor(CallerIdentity caller);
}
