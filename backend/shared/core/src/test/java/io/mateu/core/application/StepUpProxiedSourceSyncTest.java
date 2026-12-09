package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.security.stepup.StepUpGate;
import io.mateu.core.infra.security.stepup.StepUpVerifyActionRunner;
import io.mateu.core.infra.security.stepup.Totp;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.StepUpChallengeDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.RestOptions;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.RestSourceEntry;
import io.mateu.uidl.data.RestSourceProvenance;
import io.mateu.uidl.data.StepUpPolicy;
import io.mateu.uidl.interfaces.RestSourceCatalogSupplier;
import io.mateu.uidl.security.TotpSecrets;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Step-up declared as DATA: a catalogue entry with {@code stepUp:} is always proxied, and the
 * server calls the endpoint only once the request carries a proof — the same proof as a
 * {@code @StepUp} action, bound to that {@code __restfetch__} request.
 */
class StepUpProxiedSourceSyncTest {

  static final int PORT = 19181;
  static final String BASE = "http://127.0.0.1:" + PORT;
  static final String SECRET = "JBSWY3DPEHPK3PXP";
  static final AtomicInteger CALLS = new AtomicInteger();

  @SuppressWarnings("unused")
  @UI("/stepup-source")
  public static class Payees {
    @RestOptions(source = "payees")
    String payee;
  }

  /** Declared DIRECT, with stepUp: the entry turns it into a proxied one. */
  public static class Catalogue implements RestSourceCatalogSupplier {
    @Override
    public List<RestSourceEntry> restSources() {
      return List.of(
          new RestSourceEntry(
              "payees",
              RestDataSource.builder().url(BASE + "/payees").build(),
              RestSourceProvenance.existing,
              Map.of(),
              "",
              "",
              null,
              "",
              new StepUpPolicy("PT2M", "totp")));
    }
  }

  static TestMateu mateu;
  static HttpServer upstream;

  @BeforeAll
  static void boot() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
    upstream.createContext(
        "/payees",
        exchange -> {
          CALLS.incrementAndGet();
          var answer = "[{\"value\": \"p1\", \"label\": \"Ada\"}]".getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, answer.length);
          exchange.getResponseBody().write(answer);
          exchange.close();
        });
    upstream.start();
    TotpSecrets secrets = caller -> SECRET;
    mateu = TestMateu.withUisAndBeans(List.of(new Catalogue(), secrets), Payees.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    upstream.stop(0);
  }

  @Test
  void aStepUpSourceIsProxiedWhateverItsDeclarationSays() {
    var entry = new Catalogue().restSources().get(0);
    assertThat(entry.source().proxy()).isTrue();
  }

  @Test
  void theEndpointIsCalledOnlyWithAProof() {
    var headers = TestIdentities.headersWithRoles("payer");
    var held = mateu.run(fetch(), headers);
    assertThat(CALLS.get()).isZero();
    var challenge = challengeOf(held);

    var proof = proofFor(challenge, headers);
    var withProof = new HashMap<>(headers);
    withProof.put(StepUpGate.HEADER, proof);
    var answer = mateu.run(fetch(), withProof);
    assertThat(CALLS.get()).isEqualTo(1);
    assertThat(String.valueOf(answer.appData())).contains("Ada");
  }

  private static RunActionRqDto fetch() {
    return RunActionRqDto.builder()
        .route("/stepup-source")
        .actionId("__restfetch__")
        .serverSideType(Payees.class.getName())
        .parameters(Map.of("_sourceKind", "options", "_sourceId", "payee"))
        .componentState(Map.of())
        .build();
  }

  private static StepUpChallengeDto challengeOf(UIIncrementDto answer) {
    return answer.commands().stream()
        .filter(c -> c.type() == UICommandTypeDto.StepUpRequired)
        .map(c -> (StepUpChallengeDto) c.data())
        .findFirst()
        .orElseThrow(() -> new AssertionError("no StepUpRequired in " + answer));
  }

  @SuppressWarnings("unchecked")
  private static String proofFor(StepUpChallengeDto challenge, Map<String, String> headers) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/stepup-source")
                .actionId(StepUpVerifyActionRunner.ACTION_ID)
                .serverSideType(Payees.class.getName())
                .parameters(
                    Map.of(
                        "challenge",
                        challenge.challenge(),
                        "response",
                        Totp.code(SECRET, System.currentTimeMillis() / 1000)))
                .build(),
            headers);
    var stepUp =
        answer.fragments().stream()
            .map(f -> f.data())
            .filter(d -> d instanceof Map<?, ?> m && m.containsKey("_stepUp"))
            .map(d -> (Map<String, Object>) ((Map<String, Object>) d).get("_stepUp"))
            .findFirst()
            .orElseThrow();
    return (String) stepUp.get("proof");
  }
}
