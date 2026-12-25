package io.mateu.core.infra.offline;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.core.util.Separators;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The Java reference of {@code conformance/offline/sync.json}: a scripted protocol scenario — the
 * requests a device sends ({@code _offline-manifest|pack|pull|push}) and what the server answers,
 * normalised — that the .NET and Python ports replay against the same fixture app (described in the
 * file's {@code fixture}). The steps are curated in the file; their {@code expect} is Java's.
 *
 * <pre>
 * mvn -pl shared/core test -Dtest=OfflineProtocolCorpusTest -Doffline.protocol.write=true
 * </pre>
 */
class OfflineProtocolCorpusTest {

  static final Path CORPUS = Path.of("../../../conformance/offline/sync.json");
  static final ObjectMapper OM = new ObjectMapper();

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    OfflineManifests.reset();
    mateu = TestMateu.withUisAndBeans(OfflineFixtures.sources(), OfflineFixtures.Shell.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    OfflineManifests.reset();
  }

  @Test
  void theScenarioAnswersWhatTheJavaReferenceAnswers() throws Exception {
    OfflineFixtures.reset();
    IdempotencyKeys.clear();
    var root = (ObjectNode) OM.readTree(Files.readString(CORPUS));
    var write = Boolean.getBoolean("offline.protocol.write");
    var failures = new java.util.ArrayList<String>();
    for (var step : root.get("scenario")) {
      var actual = answer(step);
      if (write) {
        ((ObjectNode) step).set("expect", actual);
      } else if (!actual.equals(step.get("expect"))) {
        failures.add(step.get("name").asText() + ": Java answers " + actual);
      }
    }
    if (write) {
      var printer =
          new DefaultPrettyPrinter()
              .withSeparators(
                  Separators.createDefaultInstance()
                      .withObjectFieldValueSpacing(Separators.Spacing.AFTER))
              .withArrayIndenter(DefaultIndenter.SYSTEM_LINEFEED_INSTANCE);
      Files.writeString(CORPUS, OM.writer(printer).writeValueAsString(root) + "\n");
    }
    assertThat(failures).isEmpty();
  }

  @SuppressWarnings("unchecked")
  static JsonNode answer(JsonNode step) {
    var parameters = OM.convertValue(step.path("parameters"), Map.class);
    var headers = new LinkedHashMap<String, String>();
    if (step.hasNonNull("as")) {
      headers.putAll(TestIdentities.headersWithRoles(step.get("as").asText()));
    }
    if (step.hasNonNull("idempotencyKey")) {
      headers.put(IdempotencyKeys.HEADER, step.get("idempotencyKey").asText());
    }
    try {
      var increment =
          mateu.run(
              RunActionRqDto.builder()
                  .route("")
                  .consumedRoute("")
                  .serverSideType(OfflineFixtures.Shell.class.getName())
                  .actionId(step.get("action").asText())
                  .initiatorComponentId("app")
                  .componentState(Map.of())
                  .parameters(parameters == null ? Map.of() : parameters)
                  .build(),
              headers);
      var json = (Map<String, Object>) WireMapper.shared().convertValue(increment, Map.class);
      var messages = (List<Map<String, Object>>) json.get("messages");
      var fragments = (List<Map<String, Object>>) json.get("fragments");
      if (fragments == null || fragments.isEmpty()) {
        var error = OM.createObjectNode();
        error.put(
            "error",
            messages == null || messages.isEmpty()
                ? ""
                : String.valueOf(messages.get(0).get("text")));
        return error;
      }
      var data = (Map<String, Object>) fragments.get(0).get("data");
      var value = data.values().iterator().next();
      // through text, so numbers read back as the file has them
      var node = OM.readTree(OM.writeValueAsString(value));
      if (step.hasNonNull("member")) {
        // one member of the answer only (a pack's fieldTypes, say: its templates are too big)
        return normalised(node.path(step.get("member").asText()));
      }
      if (step.path("keysOnly").asBoolean(false)) {
        var keys = OM.createArrayNode();
        node.fieldNames().forEachRemaining(keys::add);
        var out = OM.createObjectNode();
        out.set("keys", keys);
        return out;
      }
      return normalised(node);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException(e);
    } catch (MateuForbiddenException refused) {
      var out = OM.createObjectNode();
      out.put("status", refused.status());
      return out;
    }
  }

  /** Opaque values every backend computes its own way: a content hash, the schema hash. */
  static JsonNode normalised(JsonNode node) {
    if (node instanceof ObjectNode object) {
      var out = OM.createObjectNode();
      object
          .fields()
          .forEachRemaining(
              e -> {
                var key = e.getKey();
                if ((key.equals("nextCursor")
                        || key.equals("schema")
                        || key.equals("build")
                        || key.equals("ticket"))
                    && e.getValue().isTextual()) {
                  out.put(key, "<" + key + ">");
                } else {
                  out.set(key, normalised(e.getValue()));
                }
              });
      return out;
    }
    if (node instanceof ArrayNode array) {
      var out = OM.createArrayNode();
      array.forEach(v -> out.add(normalised(v)));
      return out;
    }
    return node;
  }
}
