package io.mateu.core.infra.security.bff;

import io.mateu.core.infra.security.SignInProviders.BffProvider;

/**
 * What the {@code bff} endpoints ask an OpenID Connect provider, as its confidential client. The
 * default speaks HTTP ({@link HttpBffIdentityProvider}); tests replace it.
 */
public interface BffIdentityProvider {

  /** The endpoints of the provider's discovery document that a bff client uses. */
  record Discovery(
      String issuer,
      String authorizationEndpoint,
      String tokenEndpoint,
      String endSessionEndpoint,
      String revocationEndpoint) {}

  /** A token endpoint answer. */
  record Tokens(String accessToken, String refreshToken, String idToken, long expiresIn) {
    @Override
    public String toString() {
      return "Tokens[expiresIn=" + expiresIn + "]";
    }
  }

  /** The provider refused or could not be reached; {@code code} is short and safe to show. */
  final class Failure extends RuntimeException {
    private final String code;

    public Failure(String code, String message) {
      super(message);
      this.code = code;
    }

    public String code() {
      return code;
    }
  }

  Discovery discover(String issuer);

  /** Redeems an authorization code (with the PKCE verifier and the same redirect URI). */
  Tokens redeem(
      BffProvider provider, Discovery discovery, String code, String verifier, String redirectUri);

  /** The refresh-token grant. */
  Tokens refresh(BffProvider provider, Discovery discovery, String refreshToken);

  /** Revokes a refresh token where the provider supports it (RFC 7009); never throws. */
  void revoke(BffProvider provider, Discovery discovery, String refreshToken);
}
