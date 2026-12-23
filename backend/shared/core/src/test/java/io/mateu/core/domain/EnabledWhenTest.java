package io.mateu.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/client/enabled-when.json}: over an empty, a missing or a
 * wrong value the server says of a condition what the renderers' own evaluator says.
 */
class EnabledWhenTest {

  static final JsonNode SPEC = read();

  static JsonNode read() {
    try {
      return io.mateu.core.infra.WireMapper.shared()
          .readTree(Path.of("../../../conformance/client/enabled-when.json").toFile());
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  static Stream<JsonNode> cases() {
    return StreamSupport.stream(SPEC.path("cases").spliterator(), false);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  @SuppressWarnings("unchecked")
  void theServerSaysWhatTheRendererDoes(JsonNode c) {
    var expected = new LinkedHashMap<String, String>();
    var said = new LinkedHashMap<String, String>();
    c.path("enabled")
        .properties()
        .forEach(
            e -> {
              expected.put(e.getKey(), e.getValue().asText());
              var state = new LinkedHashMap<String, Object>();
              state.put("limit", 2);
              if (!e.getKey().equals("missing")) {
                var field = c.path("field").asText();
                state.put(
                    field,
                    io.mateu.core.infra.WireMapper.shared()
                        .convertValue(
                            SPEC.path("values").path(field).path(e.getKey()), Object.class));
              }
              var roots =
                  Map.<String, Object>of(
                      "appState", Map.of(), "selection", List.of(), "selectionCount", 0);
              String answer;
              try {
                answer =
                    String.valueOf(
                        ProxyExpression.truthy(
                            ProxyExpression.evaluate(
                                c.path("enabledWhen").asText(),
                                state,
                                Map.of(),
                                key -> null,
                                roots)));
              } catch (ProxyExpression.Unsupported outside) {
                answer = "unsupported";
              } catch (RuntimeException failed) {
                answer = "error";
              }
              said.put(e.getKey(), answer);
            });
    assertThat(said).as(c.path("enabledWhen").asText()).isEqualTo(expected);
  }
}
