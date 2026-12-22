package io.mateu.uidl.security;

import io.mateu.uidl.annotations.Experimental;

/**
 * What a user needs to set a verifier up the first time they are asked — today, an authenticator
 * app: the {@code otpauth://} URI (the QR code the renderer draws encodes it; tapping it on a phone
 * opens the authenticator) and the same secret in Base32 for typing it by hand. The prompt then
 * asks for the first code, which confirms the enrolment.
 *
 * <p>The only answer of Mateu that ever carries a secret: shown once, to the signed-in user, before
 * anything was stored as theirs.
 *
 * @param uri {@code otpauth://totp/<issuer>:<user>?secret=…&issuer=…&digits=6&period=30}
 * @param secret the Base32 secret, for typing it into the app
 */
@Experimental("Step-up verifiers (3.4)")
public record StepUpEnrolment(String uri, String secret) {

  @Override
  public String toString() {
    // never the secret in a log line that prints the record
    return "StepUpEnrolment[…]";
  }
}
