package io.mateu.core.infra.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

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
 * {@code conformance/rum/ingest.json}: what a RUM body becomes — the same in Java, .NET, Python and
 * TypeScript (RumConformanceTests, test_rum_conformance.py, rum.conformance.test.ts).
 */
class RumIngestConformanceTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final long NOW = 1_766_400_000_500L;

  static JsonNode corpus() throws Exception {
    var file =
        Path.of(System.getProperty("user.dir"))
            .resolve("../../../conformance/rum/ingest.json")
            .normalize();
    return JSON.readTree(file.toFile());
  }

  @TestFactory
  List<DynamicTest> everyBackendRecordsTheSame() throws Exception {
    var tests = new ArrayList<DynamicTest>();
    for (var c : corpus().get("cases")) {
      tests.add(DynamicTest.dynamicTest(c.get("name").asText(), () -> check(c)));
    }
    return tests;
  }

  private static void check(JsonNode c) throws Exception {
    var cap = c.path("config").path("maxSeries").asInt(500);
    var body =
        c.has("bodyText") ? c.get("bodyText").asText() : JSON.writeValueAsString(c.get("body"));
    var result = RumIngest.normalize(body, new RumIngest.SeriesGuard(cap), NOW);
    var expect = c.get("expect");
    assertThat(result.status()).isEqualTo(expect.get("status").asInt());
    var expected = expect.get("measurements");
    assertThat(result.measurements()).hasSize(expected.size());
    for (int i = 0; i < expected.size(); i++) {
      var e = expected.get(i);
      var m = result.measurements().get(i);
      assertThat(m.instrument()).as("instrument #" + i).isEqualTo(e.get("instrument").asText());
      assertThat(m.value()).as("value #" + i).isCloseTo(e.get("value").asDouble(), within(1e-9));
      Map<String, String> attributes = new LinkedHashMap<>();
      e.get("attributes")
          .fields()
          .forEachRemaining(f -> attributes.put(f.getKey(), f.getValue().asText()));
      assertThat(m.attributes()).as("attributes #" + i).isEqualTo(attributes);
      assertThat(m.traceId())
          .as("traceId #" + i)
          .isEqualTo(e.has("traceId") ? e.get("traceId").asText() : null);
    }
    var spans = expect.get("spans");
    assertThat(result.spans()).hasSize(spans.size());
    for (int i = 0; i < spans.size(); i++) {
      var e = spans.get(i);
      var s = result.spans().get(i);
      assertThat(s.name()).isEqualTo(e.get("name").asText());
      assertThat(s.traceId()).isEqualTo(e.get("traceId").asText());
      assertThat(s.parentSpanId()).isEqualTo(e.get("parentSpanId").asText());
      assertThat(s.durationMillis()).isEqualTo(e.get("durationMs").asLong());
    }
  }

  @TestFactory
  List<DynamicTest> moreThanFiftyEventsAreCut() {
    var events = new StringBuilder();
    for (int i = 0; i < 60; i++) {
      events.append(i == 0 ? "" : ",").append("{\"t\":\"longtask\",\"route\":\"/\",\"value\":60}");
    }
    var result =
        RumIngest.normalize(
            "{\"renderer\":\"vaadin\",\"events\":[" + events + "]}",
            new RumIngest.SeriesGuard(10),
            NOW);
    return List.of(
        DynamicTest.dynamicTest(
            "50 of 60",
            () -> assertThat(result.measurements()).hasSize(RumIngest.MAX_EVENTS_PER_BODY)));
  }
}
