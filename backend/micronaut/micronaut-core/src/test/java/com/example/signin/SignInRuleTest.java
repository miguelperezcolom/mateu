package com.example.signin;

import io.mateu.integrationtests.SignInRuleContract;
import io.micronaut.context.annotation.Requires;
import io.micronaut.http.HttpRequest;
import io.micronaut.http.annotation.Controller;
import io.micronaut.http.annotation.Delete;
import io.micronaut.http.annotation.Get;
import io.micronaut.http.annotation.Patch;
import io.micronaut.http.annotation.Put;
import io.micronaut.runtime.server.EmbeddedServer;
import io.micronaut.security.annotation.Secured;
import io.micronaut.security.authentication.Authentication;
import io.micronaut.security.filters.AuthenticationFetcher;
import io.micronaut.security.rules.SecurityRule;
import io.micronaut.test.extensions.junit5.annotation.MicronautTest;
import io.micronaut.test.support.TestPropertyProvider;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.reactivestreams.Publisher;
import reactor.core.publisher.Mono;

/** The guide's recipe for Micronaut, read from the guide, on a real server. */
@MicronautTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SignInRuleTest implements TestPropertyProvider {

  @Inject EmbeddedServer server;

  @Override
  public Map<String, String> getProperties() {
    var recipe =
        new LinkedHashMap<>(
            SignInRuleContract.recipeProperties("application.properties (Micronaut)"));
    // Token stands in for the validation of the token
    recipe.keySet().removeIf(key -> key.startsWith("micronaut.security.token."));
    recipe.put("micronaut.security.enabled", "true");
    recipe.put("test.sign-in-rule", "true");
    return recipe;
  }

  @Test
  void onlySignedInCallersOpenOrRunAnything() {
    SignInRuleContract.isTheGuides(SignedInOnly.class, "SignedInOnly.java (Micronaut)");
    var contract = new SignInRuleContract(server.getPort());
    // Micronaut's own rules still decide on what is theirs
    contract.asksForASignIn("GET", "/beans", "/routes", "/threaddump", "/own/secured");
    contract.onlySignedInCallersOpenOrRunAnything(
        Map.of("Authorization", "Bearer good"),
        List.of("/hello", "/yaml-parity"),
        // a YAML mount has no page of its own in an application with a @UI at the root
        List.of("/hello"));
  }

  @Controller("/own")
  @Requires(property = "test.sign-in-rule", value = "true")
  static class Own {
    @Put("/thing")
    String put() {
      return "ran";
    }

    @Patch("/thing")
    String patch() {
      return "ran";
    }

    @Delete("/thing")
    String delete() {
      return "ran";
    }

    @Get("/secured")
    @Secured(SecurityRule.IS_AUTHENTICATED)
    String secured() {
      return "ran";
    }
  }

  /** Stands in for micronaut-security-jwt: one token is good. */
  @Singleton
  @Requires(property = "test.sign-in-rule", value = "true")
  static class Token implements AuthenticationFetcher<HttpRequest<?>> {
    @Override
    public Publisher<Authentication> fetchAuthentication(HttpRequest<?> request) {
      return "Bearer good".equals(request.getHeaders().get("Authorization"))
          ? Mono.just(Authentication.build("alice"))
          : Mono.empty();
    }
  }
}
