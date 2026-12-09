package io.mateu.demo.fieldservice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * The YAML Parts catalogue offline, end to end over HTTP: the server pulls the demo's own REST API
 * (the `list` source of offline.yaml's `parts` dataset) and sends a phone's changes through its
 * create/update sources — what a phone does at sync time (design/offline/protocol.md §7).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PartsCatalogueOfflineTest {

  static final ObjectMapper JSON = new ObjectMapper();

  @LocalServerPort int port;

  @BeforeEach
  void seed() {
    PartsController.seed();
  }

  @SuppressWarnings("unchecked")
  Map<String, Object> offline(String actionId, String key, Map<String, Object> parameters)
      throws Exception {
    var body = new LinkedHashMap<String, Object>();
    body.put("route", "");
    body.put("consumedRoute", "");
    body.put("serverSideType", Shell.class.getName());
    body.put("actionId", actionId);
    body.put("componentState", Map.of());
    body.put("parameters", parameters);
    var request =
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/mateu/v3/sync/x"))
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", UUID.randomUUID().toString())
            .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)))
            .build();
    var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
    assertEquals(200, response.statusCode(), response.body());
    var answer = JSON.readValue(response.body(), Map.class);
    var fragments = (List<Map<String, Object>>) answer.get("fragments");
    return (Map<String, Object>) ((Map<String, Object>) fragments.get(0).get("data")).get(key);
  }

  @Test
  @SuppressWarnings("unchecked")
  void thePhoneHoldsTheCatalogueAndItsChangesReachTheApi() throws Exception {
    var manifest = offline("_offline-manifest", "_offline_manifest", Map.of());
    var parts =
        ((List<Map<String, Object>>) manifest.get("datasets"))
            .stream().filter(d -> "parts".equals(d.get("name"))).findFirst().orElseThrow();
    assertEquals("parts", ((Map<String, Object>) parts.get("rest")).get("list"));
    assertEquals(true, parts.get("canCreateOffline"));

    var pulled = offline("_offline-pull", "_offline_pull", Map.of("dataset", "parts"));
    assertEquals(12, ((List<?>) pulled.get("upserts")).size());

    var pack = offline("_offline-pack", "_offline_pack", Map.of("route", "/parts"));
    assertNotNull(pack.get("list"));
    assertNotNull(pack.get("view"));
    assertNotNull(pack.get("create"));
    assertTrue(((List<String>) pack.get("offlineActions")).contains("save"));

    var id = UUID.nameUUIDFromBytes("part-0".getBytes()).toString();
    var record = new LinkedHashMap<>(PartsController.PARTS.get(id));
    record.put("name", "Pressure valve (brass)");
    var updated =
        offline(
            "_offline-push",
            "_offline_push",
            Map.of(
                "dataset", "parts",
                "change",
                    Map.of(
                        "op", "update", "key", id, "record", record,
                        "changedFields", Map.of("name", "Pressure valve (brass)"),
                        "changeId", UUID.randomUUID().toString())));
    assertEquals("accepted", updated.get("result"));
    assertEquals("Pressure valve (brass)", PartsController.PARTS.get(id).get("name"));

    var made = UUID.randomUUID().toString();
    var created =
        offline(
            "_offline-push",
            "_offline_push",
            Map.of(
                "dataset", "parts",
                "change",
                    Map.of(
                        "op", "create", "key", made,
                        "record", Map.of("id", made, "name", "Gasket", "category", "water", "price", 3.5),
                        "changeId", UUID.randomUUID().toString())));
    assertEquals("accepted", created.get("result"));
    assertEquals("Gasket", PartsController.PARTS.get(made).get("name"));
  }
}
