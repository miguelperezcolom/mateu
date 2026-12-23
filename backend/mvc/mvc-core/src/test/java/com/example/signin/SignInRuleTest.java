package com.example.signin;

import static org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT;

import com.example.parity.ParityApp;
import io.mateu.integrationtests.SignInRuleContract;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

/** The guide's recipe for Spring Boot, on a real server. */
@SpringBootTest(webEnvironment = RANDOM_PORT, classes = SignInRuleTest.App.class)
class SignInRuleTest {

  @LocalServerPort int port;

  @Test
  void onlySignedInCallersOpenOrRunAnything() {
    SignInRuleContract.isTheGuides(SecurityConfig.class, "SecurityConfig.java (Spring)");
    new SignInRuleContract(port)
        .onlySignedInCallersOpenOrRunAnything(
            Map.of("Authorization", "Bearer good"), List.of("/hello", "/yaml-parity"));
  }

  @Configuration
  @EnableAutoConfiguration
  @Import(SecurityConfig.class)
  @ComponentScan(
      basePackages = "com.example.parity",
      excludeFilters =
          @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = ParityApp.class))
  static class App {

    @RestController
    static class Own {
      @RequestMapping(
          path = "/own/thing",
          method = {RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE})
      String thing() {
        return "ran";
      }
    }

    /** Stands in for the identity provider: one token is good. */
    @Bean
    JwtDecoder decoder() {
      return token -> {
        if (!"good".equals(token)) {
          throw new BadJwtException("not a token of ours");
        }
        return Jwt.withTokenValue(token)
            .header("alg", "RS256")
            .subject("alice")
            .expiresAt(Instant.now().plusSeconds(600))
            .build();
      };
    }
  }
}
