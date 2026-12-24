package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.UI;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** {@code @Load} on a plain field, and on a field for its whole section. */
class FieldAndSectionLoadsTest {

  /** Its fields are the page's under its name. */
  public static class Desk {
    @ReadOnly
    @Load(url = "/figures", proxy = true, resultPath = "total")
    public String total;
  }

  @UI("/stay")
  public static class Stay {
    @Section("Figures")
    @ReadOnly
    @Load(url = "/figures", proxy = true, resultPath = "total")
    public String total;

    @Section("Dates")
    @Load(
        action = "loadStay",
        into = {"arrival", "nights"},
        section = true)
    public String arrival;

    public String nights;

    @Section("Other")
    public String remarks;

    public Desk desk = new Desk();

    @Button
    void loadStay() {
      arrival = "2027-01-02";
      nights = "3";
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  private TestMateu mateu;

  @AfterEach
  void close() {
    mateu.close();
  }

  private JsonNode run(String action, Map<String, Object> parameters) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route("/stay")
                .serverSideType(Stay.class.getName())
                .actionId(action)
                .componentState(Map.of())
                .parameters(parameters)
                .build()));
  }

  private static JsonNode partOf(JsonNode page, String id) {
    for (var one : page.findParents("load")) {
      if (one.path("load").isObject() && id.equals(one.path("id").asText())) {
        return one;
      }
    }
    throw new AssertionError("no part " + id + " in " + page);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theFieldIsAPartAndSoIsTheSectionsBody(boolean resolvers) {
    mateu =
        (resolvers
                ? TestMateu.withCompiledRouteResolvers(Stay.class)
                : TestMateu.withUis(Stay.class))
            .renderer(TestMateu.LOADS_LATER);
    var page = run("", Map.of());
    assertThat(partOf(page, "total").toString())
        .contains("\"fieldId\":\"total\"")
        .doesNotContain("\"fieldId\":\"arrival\"");
    // two nested fields of one name are two parts
    assertThat(partOf(page, "desk-total").toString()).contains("\"fieldId\":\"desk-total\"");
    // the whole section's fields, and no other's
    assertThat(partOf(page, "arrival").toString())
        .contains("\"fieldId\":\"arrival\"", "\"fieldId\":\"nights\"")
        .doesNotContain("\"fieldId\":\"remarks\"", "\"fieldId\":\"total\"");
    assertThat(run("loadStay", Map.of("_load", "arrival")).toString())
        .contains("2027-01-02", "\"nights\":\"3\"");
  }
}
