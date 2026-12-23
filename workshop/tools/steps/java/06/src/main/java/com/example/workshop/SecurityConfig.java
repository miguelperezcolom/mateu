package com.example.workshop;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Workshop, lab 06. Mateu OFFERS the sign-in (application.properties: the Keycloak provider); the
 * browser runs OpenID Connect against Keycloak and sends {@code Authorization: Bearer <token>} on
 * every Mateu call. Checking that token is Spring's job, as for any other client of your API: the
 * page and its assets stay open (GETs: the client has to load to sign in), everything else, which
 * is how Mateu opens a page and runs an action (POST), needs a valid token and answers 401 — not a
 * redirect — without one, which is what makes the client sign in.
 */
@Configuration
public class SecurityConfig {

  @Bean
  SecurityFilterChain security(HttpSecurity http) throws Exception {
    return http.authorizeHttpRequests(
            a ->
                a.requestMatchers(HttpMethod.GET)
                    .permitAll()
                    .requestMatchers(HttpMethod.HEAD)
                    .permitAll()
                    .requestMatchers(HttpMethod.OPTIONS)
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
        .build();
  }
}
