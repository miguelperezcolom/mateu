package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

/**
 * The proxied leg of conformance/client/service-errors.json: what a failed call's body says — the
 * toast's message and the fields it names — read the same here as in every client.
 */
class ServiceErrorsCorpusTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @TestFactory
  List<DynamicTest> theProxyReadsAnErrorBodyAsTheBrowserDoes() throws Exception {
    var corpus =
        JSON.readTree(
            Path.of(System.getProperty("user.dir"))
                .resolve("../../../conformance/client/service-errors.json")
                .normalize()
                .toFile());
    var tests = new ArrayList<DynamicTest>();
    for (var c : corpus.get("cases")) {
      tests.add(
          DynamicTest.dynamicTest(
              c.get("name").asText(),
              () -> {
                var body = c.get("body").asText();
                assertThat(RestProxyCalls.serviceMessageOf(body))
                    .isEqualTo(c.get("message").isNull() ? null : c.get("message").asText());
                assertThat(ServiceFieldErrors.of(body)).isEqualTo(expected(c.get("fieldErrors")));
              }));
    }
    return tests;
  }

  private static Map<String, String> expected(JsonNode node) {
    if (node == null || node.isNull()) return null;
    var out = new LinkedHashMap<String, String>();
    node.properties().forEach(e -> out.put(e.getKey(), e.getValue().asText()));
    return out;
  }
}
