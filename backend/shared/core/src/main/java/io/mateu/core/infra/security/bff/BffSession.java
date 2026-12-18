package io.mateu.core.infra.security.bff;

/**
 * One signed-in browser of a {@code bff} provider: a "family" of handles, of which only the newest
 * ({@code currentHandle}) is valid and the one before ({@code previousHandle}) is remembered to
 * tell a concurrent refresh (within the grace window) from a replayed copy (a reuse: the family is
 * revoked). Handles are stored as their SHA-256 ({@link BffAuthEndpoint} hashes them), so a store
 * dump does not hold a usable cookie. The tokens are the identity provider's and never leave the
 * server except the access token, in a refresh answer.
 *
 * @param familyId a random id, stable for the whole sign-in
 * @param providerId the {@code bff} provider it signed in with
 * @param currentHandle the hash of the only handle that refreshes
 * @param previousHandle the hash of the handle it replaced, or null
 * @param rotatedAt when {@code currentHandle} was issued (epoch millis)
 * @param accessToken the identity provider's access token
 * @param accessExpiresAt when it expires (epoch millis)
 * @param refreshToken the identity provider's refresh token, or null
 * @param idToken the id token (for the end-session hint), or null
 * @param createdAt when the user signed in (epoch millis)
 * @param expiresAt when the session ends whatever happens (epoch millis)
 */
public record BffSession(
    String familyId,
    String providerId,
    String currentHandle,
    String previousHandle,
    long rotatedAt,
    String accessToken,
    long accessExpiresAt,
    String refreshToken,
    String idToken,
    long createdAt,
    long expiresAt) {

  /** This session with a new current handle; the current one becomes the previous one. */
  public BffSession rotated(String newHandle, long now) {
    return new BffSession(
        familyId,
        providerId,
        newHandle,
        currentHandle,
        now,
        accessToken,
        accessExpiresAt,
        refreshToken,
        idToken,
        createdAt,
        expiresAt);
  }

  /** This session with the tokens of a refresh (a refresh token not returned is kept). */
  public BffSession withTokens(BffIdentityProvider.Tokens tokens, long now) {
    return new BffSession(
        familyId,
        providerId,
        currentHandle,
        previousHandle,
        rotatedAt,
        tokens.accessToken(),
        now + tokens.expiresIn() * 1000,
        tokens.refreshToken() != null ? tokens.refreshToken() : refreshToken,
        tokens.idToken() != null ? tokens.idToken() : idToken,
        createdAt,
        expiresAt);
  }

  @Override
  public String toString() {
    // never the tokens, never the handles
    return "BffSession[" + familyId + ", " + providerId + "]";
  }
}
