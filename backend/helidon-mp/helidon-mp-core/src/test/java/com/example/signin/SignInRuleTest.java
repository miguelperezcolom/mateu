package com.example.signin;

import static org.junit.jupiter.api.Assertions.assertEquals;

import io.helidon.microprofile.server.ServerCdiExtension;
import io.helidon.microprofile.testing.junit5.AddBean;
import io.helidon.microprofile.testing.junit5.AddConfig;
import io.helidon.microprofile.testing.junit5.HelidonTest;
import io.mateu.integrationtests.SignInRuleContract;
import jakarta.enterprise.inject.spi.CDI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The guide's recipe for Helidon MP, on a real server. */
@HelidonTest
@AddBean(SignedInOnly.class)
@AddBean(OwnEndpoints.class)
@AddConfig(key = "mateu.helidon.authentication-required", value = "true")
class SignInRuleTest {

  @Test
  void onlySignedInCallersOpenOrRunAnything() {
    assertEquals(
        "true",
        SignInRuleContract.recipeProperties("microprofile-config.properties (Helidon)")
            .get("mateu.helidon.authentication-required"));
    SignInRuleContract.isTheGuides(SignedInOnly.class, "SignedInOnly.java (Helidon)");
    var port = CDI.current().getBeanManager().getExtension(ServerCdiExtension.class).port();
    new SignInRuleContract(port)
        .onlySignedInCallersOpenOrRunAnything(
            Map.of("Authorization", "Parity user"), List.of("/hello", "/yaml-parity"));
  }
}
