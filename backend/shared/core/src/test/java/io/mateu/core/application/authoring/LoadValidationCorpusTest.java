package io.mateu.core.application.authoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/** {@code conformance/mcp/load-validation.json}: .NET answers the same. */
class LoadValidationCorpusTest {

  private static final ObjectMapper OM = new ObjectMapper();

  @Test
  void everyCaseSaysWhatTheCorpusPins() throws Exception {
    var corpus =
        OM.readTree(
            Files.readString(Path.of("../../../conformance/mcp/load-validation.json"))
                .replace("\r\n", "\n"));
    var validator = new UidlValidator(AuthoringResources.specsSchema(OM), OM);
    assertThat(corpus.path("cases")).isNotEmpty();
    for (var one : corpus.path("cases")) {
      var report = validator.validate(one.path("yaml").asText(), null);
      for (var list : new String[] {"errors", "warnings"}) {
        assertThat(said(report.path(list), one.path(list)))
            .as(one.path("name").asText() + " — " + list + " in " + report)
            .isEqualTo(one.path(list));
      }
    }
  }

  private static JsonNode said(JsonNode issues, JsonNode expected) {
    var out = OM.createArrayNode();
    for (int i = 0; i < issues.size(); i++) {
      var issue = issues.get(i);
      var line = out.addArray().add(issue.path("code").asText());
      if (expected.path(i).path(1).isNull()) {
        line.addNull();
      } else {
        line.add(issue.path("message").asText());
      }
      line.add(issue.path("path").asText());
      line.add(issue.path("line").asInt()).add(issue.path("column").asInt());
    }
    return out;
  }
}
