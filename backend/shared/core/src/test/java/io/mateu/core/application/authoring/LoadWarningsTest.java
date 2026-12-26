package io.mateu.core.application.authoring;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** What the validator says of a load that would never happen. */
class LoadWarningsTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String IN_AN_OVERLAY =
      "Loads in a dialog or drawer an action returns do not load in 3.5: this part shows 'Not"
          + " available.'";
  private static final String IN_A_GRID_FIELD =
      "This column's load is not drawn inside a form's grid field: it shows blank.";

  private static List<String> warned(String yaml) {
    var report = new UidlValidator(AuthoringResources.specsSchema(JSON), JSON).validate(yaml, null);
    assertThat(report.path("errors")).as("%s", report).isEmpty();
    var out = new ArrayList<String>();
    for (JsonNode one : report.path("warnings")) {
      if ("load_not_drawn".equals(one.path("code").asText())) {
        out.add(one.path("message").asText());
      }
    }
    return out;
  }

  private static String in(String overlay, String load) {
    return """
        layout:
          type: %s
          id: ask
          content:
            type: Card
            id: open
            load: %s
        """
        .formatted(overlay, load);
  }

  @ParameterizedTest
  @ValueSource(strings = {"Dialog", "Drawer"})
  void aLoadThatReachesTheServerIsWarnedOfInAnOverlay(String overlay) {
    assertThat(warned(in(overlay, "{source: {url: /open, proxy: true}}")))
        .containsExactly(IN_AN_OVERLAY);
  }

  @ParameterizedTest
  @CsvSource({"Dialog,/open", "Card,/open"})
  void whatTheBrowserFetchesItselfDoesLoad(String overlay, String url) {
    assertThat(warned(in(overlay, "{source: {url: " + url + "}}"))).isEmpty();
  }

  @Test
  void aPartOfAPageIsNotWarnedOf() {
    assertThat(warned(in("Card", "{source: {url: /open, proxy: true}}"))).isEmpty();
  }

  @Test
  void aColumnOfAGridFieldIsWarnedOfAndAListingsIsNot() {
    var column =
        "{type: GridColumn, id: customer, label: Customer, sortable: false, load: {source: {url:"
            + " \"/customers/${row.id}\"}}}";
    assertThat(
            warned(
                "layout:\n  type: FormField\n  id: lines\n  dataType: array\n  columns:\n    - "
                    + column
                    + "\n"))
        .containsExactly(IN_A_GRID_FIELD);
    assertThat(warned("layout:\n  type: Listing\n  id: orders\n  columns:\n    - " + column + "\n"))
        .isEmpty();
  }

  private static List<String> invalid(String... parts) {
    var yaml = new StringBuilder("layout:\n  type: VerticalLayout\n  content:\n");
    for (var part : parts) {
      yaml.append("    - {type: Card, load: {source: {url: /open}}").append(part).append("}\n");
    }
    var out = new ArrayList<String>();
    new UidlValidator(AuthoringResources.specsSchema(JSON), JSON)
        .validate(yaml.toString(), null)
        .path("errors")
        .forEach(one -> out.add(one.path("code").asText() + ": " + one.path("message").asText()));
    return out;
  }

  @Test
  void aPartNeedsAnIdOfItsOwn() {
    var none = "invalid_load: A part that loads later needs an id.";
    assertThat(invalid("")).containsExactly(none);
    assertThat(invalid(", id: ' '")).containsExactly(none);
    assertThat(invalid(", id: a", ", id: b")).isEmpty();
    assertThat(invalid(", id: a", ", id: a"))
        .containsExactly("invalid_load: Two parts have the id a.");
    // the caller may be drawn one of them only
    assertThat(invalid(", id: a", ", id: a, eyesOnly: {roles: [finance]}")).isEmpty();
  }
}
