package io.mateu.demo.signin;

import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.savedrequest.HttpSessionRequestCache;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

/**
 * Two ways in, one per profile.
 *
 * <p>{@code github} (the default) — a {@code redirect} provider: Spring Security owns the login
 * (oauth2Login against GitHub) and the session cookie. Mateu only offers the sign-in: the page is
 * open, so the client can boot and send the browser to /oauth2/authorization/github; every Mateu call needs a signed-in user and answers 401 — not
 * a redirect to a login page — when there is none, which is what makes the client sign in again.
 */
@Configuration
public class SecurityConfig {

  /**
   * What needs a signed-in user: everything but a GET, whatever its address. Mateu opens a page and
   * runs an action with a POST. What a browser loads before anybody signed in (the page, its assets, the PWA
   * files) is a GET, and stays open. The rule is the sign-in guide's; do not decide on the text of
   * the address, which can be written in more ways than one.
   */
  static final RequestMatcher MATEU_CALLS =
      request -> !Set.of("GET", "HEAD", "OPTIONS").contains(request.getMethod());

  /**
   * {@code keycloak} — an {@code oidc} provider: the Mateu client runs the login itself
   * (Authorization Code + PKCE against Keycloak, a public client) and sends the access token on
   * every call; Spring only VALIDATES it, as a resource server. No session, no login page here.
   */
  @Bean
  @Profile("keycloak")
  SecurityFilterChain bearer(HttpSecurity http) throws Exception {
    return http.authorizeHttpRequests(
            a -> a.requestMatchers(MATEU_CALLS).authenticated().anyRequest().permitAll())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .exceptionHandling(
            e ->
                e.defaultAuthenticationEntryPointFor(
                    new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED), MATEU_CALLS))
        .build();
  }

  @Bean
  @Profile("!keycloak")
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    RequestMatcher mateuCalls = MATEU_CALLS;
    // Spring returns the user, after the login, to the last request it refused. With Mateu that is
    // always one of its calls (a sync POST, an SSE stream…), never a page: the page itself is
    // open. So only pages are remembered, and after signing in the user is back on the app.
    HttpSessionRequestCache pagesOnly = new HttpSessionRequestCache();
    pagesOnly.setRequestMatcher(request -> !mateuCalls.matches(request));
    http.authorizeHttpRequests(
            a -> a.requestMatchers(mateuCalls).authenticated().anyRequest().permitAll())
        .requestCache(c -> c.requestCache(pagesOnly))
        .oauth2Login(Customizer.withDefaults())
        .exceptionHandling(
            e ->
                e.defaultAuthenticationEntryPointFor(
                    new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED), mateuCalls))
        // Mateu's Sign out button is a plain navigation (mateu.auth.logout-url=/logout).
        .logout(
            l ->
                l.logoutRequestMatcher(
                        PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/logout"))
                    .logoutSuccessUrl("/"));
    return http.build();
  }
}
