package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.RestAction;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.SecretsProvider;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An API that refuses a write with a validation answer (RFC 7807 problem+json) names the fields:
 * the proxied leg passes them on as {@code _restfetchError.fieldErrors}, next to the toast's {@code
 * detail}, so the renderer marks those fields instead of showing one generic toast.
 */
class RestProxyFieldErrorsSyncTest {

  static HttpServer api;
  static TestMateu mateu;

  @SuppressWarnings("unused")
  @UI("/proxyproblem")
  @Title("Proxy problem")
  public static class ProblemForm {
    public String name;

    @RestAction(url = "${secret.PROBLEM_API}/people", method = "POST", proxy = true)
    public void create() {}
  }

  static class ProblemSecrets implements SecretsProvider {
    @Override
    public String getSecret(String key) {
      return "PROBLEM_API".equals(key) ? "http://127.0.0.1:" + api.getAddress().getPort() : null;
    }
  }

  @BeforeAll
  static void boot() throws Exception {
    api = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    api.createContext(
        "/people",
        exchange -> {
          var body =
              "{\"type\":\"about:blank\",\"title\":\"Bad Request\",\"status\":400,"
                  + "\"detail\":\"Validation failed\","
                  + "\"errors\":[{\"pointer\":\"#/name\",\"detail\":\"must not be blank\"}]}";
          var bytes = body.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/problem+json");
          exchange.sendResponseHeaders(400, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    api.start();
    mateu = TestMateu.withUisAndBeans(List.of(new ProblemSecrets()), ProblemForm.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    api.stop(0);
  }

  @Test
  @SuppressWarnings("unchecked")
  void aValidationAnswerNamesTheFields() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/proxyproblem")
                .actionId("__restfetch__")
                .parameters(Map.of("_sourceKind", "action", "_sourceId", "create"))
                .componentState(Map.of("name", ""))
                .build());
    var error =
        (Map<String, Object>) ((Map<String, Object>) increment.appData()).get("_restfetchError");
    assertThat(error).isNotNull();
    assertThat(error.get("status")).isEqualTo(400);
    assertThat(error.get("detail")).isEqualTo("Validation failed");
    assertThat((Map<String, String>) error.get("fieldErrors"))
        .containsExactlyEntriesOf(Map.of("name", "must not be blank"));
  }
}
