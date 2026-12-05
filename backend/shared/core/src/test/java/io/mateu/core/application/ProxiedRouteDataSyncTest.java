package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * A definition-only YAML page whose route {@code data:} names a PROXIED source: the browser asks
 * the server ({@code __restfetch__} kind {@code data}) and the server answers with the record.
 * Before, nothing declared that source on the server side — a YAML page has no {@code @RestData} —
 * so the fetch answered {@code {}} and the record page stayed empty (found on the pages
 * mateu-openapi generates, whose sources are proxied by default).
 */
class ProxiedRouteDataSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @TempDir Path dir;

  @Test
  void aProxiedRouteDataSourceIsFetchedByTheServer() throws Exception {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/api/people/7",
        exchange -> {
          var body = "{\"id\":7,\"name\":\"Wedge Antilles\"}".getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    server.start();
    try {
      var base = "http://127.0.0.1:" + server.getAddress().getPort();
      SpecsDir.write(
          dir,
          Map.of(
              "routes.yaml",
              """
              type: Routes
              routes:
                - route: proxied-person/:id
                  layout: proxied-person.yaml
                  data: proxied-person-get
              """,
              "sources.yaml",
              """
              type: Sources
              sources:
                - name: proxied-person-get
                  source:
                    url: "%s/api/people/${state.id}"
                    proxy: true
              """
                  .formatted(base),
              "proxied-person.yaml",
              """
              type: Form
              title: "${state.name}"
              content:
                - type: FormField
                  id: name
                  label: Name
                  dataType: string
              """));
      var answer =
          SpecsDir.over(
              dir,
              loader -> {
                try (var mateu = TestMateu.withUis()) {
                  var load = JSON.valueToTree(mateu.sync("/proxied-person/7")).toString();
                  assertThat(load).contains("__restdata__");
                  var fetch =
                      RunActionRqDto.builder()
                          .route("/proxied-person/7")
                          .consumedRoute("")
                          .actionId("__restfetch__")
                          .serverSideType("io.mateu.core.application.runaction.SeededYamlPage")
                          .componentState(Map.of("id", "7"))
                          .parameters(Map.of("_sourceKind", "data", "_sourceId", "__restdata__"))
                          .build();
                  return (com.fasterxml.jackson.databind.JsonNode)
                      JSON.valueToTree(mateu.run(fetch, Map.of()));
                }
              });
      assertThat(answer.path("appData").path("_restfetch").path("name").asText())
          .isEqualTo("Wedge Antilles");
    } finally {
      server.stop(0);
    }
  }
}
