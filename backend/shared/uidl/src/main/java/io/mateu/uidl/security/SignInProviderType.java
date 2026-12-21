package io.mateu.uidl.security;

/** How a {@link SignInProvider} signs the user in. */
public enum SignInProviderType {
  /**
   * The CLIENT runs OpenID Connect Authorization Code + PKCE against the provider's issuer (a
   * public client, no secret) and sends {@code Authorization: Bearer <access token>}.
   */
  oidc,
  /**
   * The HOST FRAMEWORK owns the login (Spring {@code oauth2Login}, Quarkus OIDC web-app, ASP.NET
   * {@code Challenge}, SAML, form login…): the client sends the browser to the provider's url and
   * the framework sets a session cookie.
   */
  redirect,
  /**
   * Mateu's own SERVER is the OpenID Connect client (a confidential one: its client secret is read
   * from {@code mateu.auth.providers.<id>.client-secret} and never leaves the server). It keeps the
   * refresh token, gives the browser an opaque HttpOnly {@code SameSite=Strict} cookie that rotates
   * on every use, and hands out short-lived access tokens the page keeps only in memory and sends
   * as {@code Authorization: Bearer}. Web only. Since 3.1.
   */
  bff
}
