package io.mateu.core.infra.security.bff;

/**
 * A sign-in on its way to the identity provider, kept by {@code state} until the callback (ten
 * minutes at most).
 *
 * @param providerId the {@code bff} provider
 * @param nonce the nonce the id token must carry
 * @param codeVerifier the PKCE verifier of the code challenge sent
 * @param redirectUri the callback URI sent (the code is redeemed with the same one)
 * @param returnTo where the browser goes once signed in (same origin)
 * @param createdAt when it started (epoch millis)
 */
public record BffPendingLogin(
    String providerId,
    String nonce,
    String codeVerifier,
    String redirectUri,
    String returnTo,
    long createdAt) {

  @Override
  public String toString() {
    return "BffPendingLogin[" + providerId + "]";
  }
}
