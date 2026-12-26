package io.mateu.core.domain.load;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.data.Load;
import io.mateu.uidl.data.LoadBatch;
import io.mateu.uidl.data.RestDataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

/** The server's half of the rules every renderer follows, against the same corpus. */
class LoadRulesTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  /**
   * What a typed {@link Load} cannot be, or never says: the validator checks the YAML for these.
   */
  private static final List<String> NOT_TYPED =
      List.of(
          "into not a list",
          "not an object",
          "reads not plain paths",
          "a proxied part whose server reads name what it fills");

  private static JsonNode corpus(String section) throws IOException {
    return JSON.readTree(
            Files.readString(
                Path.of(System.getProperty("user.dir"))
                    .resolve("../../../conformance/client/deferred-parts.json")))
        .get(section);
  }

  private interface Check {
    void of(JsonNode one) throws Exception;
  }

  private static Stream<DynamicTest> each(String section, Check check) throws IOException {
    return StreamSupport.stream(corpus(section).spliterator(), false)
        .map(one -> DynamicTest.dynamicTest(one.path("name").asText(), () -> check.of(one)));
  }

  private static Object plain(JsonNode node) {
    return JSON.convertValue(node, Object.class);
  }

  private static String text(JsonNode node, String key) {
    return node.hasNonNull(key) ? node.get(key).asText() : null;
  }

  @SuppressWarnings("unchecked")
  private static RestDataSource source(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    return RestDataSource.builder()
        .ref(text(node, "ref"))
        .url(text(node, "url"))
        .method(text(node, "method"))
        .headers((Map<String, String>) plain(node.get("headers")))
        .body(text(node, "body"))
        .proxy(node.path("proxy").asBoolean())
        .build();
  }

  @SuppressWarnings("unchecked")
  private static Load load(JsonNode node) {
    var batch = node.get("batch");
    return new Load(
        source(node.get("source")),
        text(node, "action"),
        text(node, "resultPath"),
        (List<String>) plain(node.get("into")),
        text(node, "on"),
        text(node, "placeholder"),
        null,
        null,
        batch == null
            ? null
            : new LoadBatch(source(batch.get("source")), text(batch, "key"), null, null, null));
  }

  @TestFactory
  Stream<DynamicTest> problems() throws IOException {
    return each(
            "problems",
            one ->
                assertThat(
                        LoadRules.problemOf(
                            load(one.get("load")),
                            "column".equals(one.get("where").asText()),
                            text(one, "partId"),
                            null))
                    .isEqualTo(text(one, "expected")))
        .filter(test -> !NOT_TYPED.contains(test.getDisplayName()));
  }

  @TestFactory
  Stream<DynamicTest> keyTexts() throws IOException {
    return each(
        "keyTexts",
        one ->
            assertThat(
                    LoadPaths.keyText(
                        one.has("valueJson")
                            ? JSON.readValue(one.get("valueJson").asText(), Object.class)
                            : plain(one.get("value"))))
                .isEqualTo(text(one, "expected")));
  }

  @TestFactory
  Stream<DynamicTest> numbersAsABrowserWritesThem() {
    return Map.<Object, String>of(
            1e-6,
            "0.000001",
            1e-7,
            "1e-7",
            1.5e-8,
            "1.5e-8",
            1e20,
            "100000000000000000000",
            1e21,
            "1e+21",
            -0.0,
            "0",
            new java.math.BigDecimal("7.00"),
            "7")
        .entrySet()
        .stream()
        .map(
            one ->
                DynamicTest.dynamicTest(
                    one.getValue(),
                    () -> assertThat(LoadPaths.keyText(one.getKey())).isEqualTo(one.getValue())));
  }

  @TestFactory
  Stream<DynamicTest> paths() throws IOException {
    return each(
        "paths",
        one -> {
          var found = LoadPaths.pathOf(plain(one.get("value")), one.get("path").asText());
          assertThat(found == LoadPaths.MISSING ? null : found)
              .isEqualTo(plain(one.get("expected")));
        });
  }

  @TestFactory
  Stream<DynamicTest> batchIds() throws IOException {
    return each(
        "batchIds",
        one -> {
          var rows =
              one.has("rowsJson") ? JSON.readTree(one.get("rowsJson").asText()) : one.get("rows");
          var values = new ArrayList<Object>();
          rows.forEach(row -> values.add(LoadPaths.pathOf(plain(row), one.get("rowKey").asText())));
          assertThat(LoadRules.batchIds(values)).isEqualTo(one.get("expected").asText());
        });
  }

  @TestFactory
  Stream<DynamicTest> batchMatches() throws IOException {
    return each(
        "batchMatches",
        one -> {
          var batch = one.get("batch");
          var matched =
              LoadRules.matchBatch(
                  one.has("answerJson")
                      ? JSON.readValue(one.get("answerJson").asText(), Object.class)
                      : plain(one.get("answer")),
                  text(batch, "itemsPath"),
                  text(batch, "key"),
                  text(batch, "valuePath"));
          if (one.path("expected").isNull()) {
            assertThat(matched).isNull();
            return;
          }
          var rowKey = batch.hasNonNull("rowKey") ? text(batch, "rowKey") : text(batch, "key");
          var values = new ArrayList<Object>();
          for (var row :
              one.has("rowsJson") ? JSON.readTree(one.get("rowsJson").asText()) : one.get("rows")) {
            var id = LoadPaths.keyText(LoadPaths.pathOf(plain(row), rowKey));
            values.add(id == null ? null : matched.get(id));
          }
          assertThat(values).isEqualTo(plain(one.get("expected")));
        });
  }

  @TestFactory
  Stream<DynamicTest> sealOrigins() throws IOException {
    return each(
        "sealOrigins",
        one -> {
          var p = one.get("parts");
          assertThat(
                  LoadRules.columnSealOrigin(
                      text(p, "pageType"),
                      text(p, "route"),
                      text(p, "listingId"),
                      text(p, "columnId"),
                      text(p, "sourceRef"),
                      text(p, "sourceHash")))
              .isEqualTo(one.get("expected").asText());
        });
  }

  @TestFactory
  Stream<DynamicTest> sourceTemplateTexts() throws IOException {
    return each(
        "sourceTemplateTexts",
        one ->
            assertThat(LoadRules.sourceTemplateText(source(one.get("source"))))
                .isEqualTo(one.get("expected").asText()));
  }
}
