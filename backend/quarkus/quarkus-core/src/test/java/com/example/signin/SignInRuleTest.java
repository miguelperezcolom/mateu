package com.example.signin;

import io.mateu.integrationtests.SignInRuleContract;
import io.quarkus.security.identity.IdentityProviderManager;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.runtime.QuarkusPrincipal;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.quarkus.vertx.http.runtime.security.ChallengeData;
import io.quarkus.vertx.http.runtime.security.HttpAuthenticationMechanism;
import io.smallrye.mutiny.Uni;
import io.vertx.ext.web.RoutingContext;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** The guide's recipe for Quarkus, read from the guide, on a real server. */
@QuarkusTest
@TestProfile(SignInRuleTest.Recipe.class)
class SignInRuleTest {

  @TestHTTPResource URI server;

  @Test
  void onlySignedInCallersOpenOrRunAnything() {
    new SignInRuleContract(server.getPort())
        .onlySignedInCallersOpenOrRunAnything(
            Map.of("Authorization", "Bearer good"), List.of("/hello", "/yaml-parity"));
  }

  public static class Recipe implements QuarkusTestProfile {
    @Override
    public Map<String, String> getConfigOverrides() {
      var recipe =
          new LinkedHashMap<>(
              SignInRuleContract.recipeProperties("application.properties (Quarkus)"));
      recipe.keySet().removeIf(key -> key.startsWith("quarkus.oidc.")); // Token stands in for it
      return recipe;
    }

    @Override
    public Set<Class<?>> getEnabledAlternatives() {
      return Set.of(Token.class);
    }
  }

  /** Stands in for quarkus-oidc: one token is good. */
  @Alternative
  @ApplicationScoped
  public static class Token implements HttpAuthenticationMechanism {
    @Override
    public Uni<SecurityIdentity> authenticate(RoutingContext call, IdentityProviderManager all) {
      return "Bearer good".equals(call.request().getHeader("Authorization"))
          ? Uni.createFrom()
              .item(
                  QuarkusSecurityIdentity.builder()
                      .setPrincipal(new QuarkusPrincipal("alice"))
                      .build())
          : Uni.createFrom().nullItem();
    }

    @Override
    public Uni<ChallengeData> getChallenge(RoutingContext call) {
      return Uni.createFrom().item(new ChallengeData(401, "WWW-Authenticate", "Bearer"));
    }
  }
}
