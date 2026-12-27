package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Only a declared nested form travels twice in a state (whole, and by the ids its fields bind to).
 * Free-form data travels whole, once, and so does an object of a class that already holds it.
 */
class FreeFormStateSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  public static class Part {
    public String city = "Palma";
  }

  /** Holds one of its own class, as a comment holds the one it answers. */
  public static class Note {
    public String text = "t";
    public Part part = new Part();
    @Hidden public Note about;
  }

  @UI("/free-form")
  public static class Free {
    public Map<String, Object> map;
    public JsonNode json;
    @Hidden public Object any;
    public Part part = new Part();
    public Note note = new Note();
  }

  public static class First implements WizardStep {
    public Map<String, Object> map;
    public JsonNode json;
    @Hidden public Object any;
    public Note note = new Note();
  }

  public static class Done implements WizardStep {
    public String thanks = "";
  }

  @UI("/free-form-steps")
  public static class Steps extends Wizard {
    public First first = new First();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return this;
    }
  }

  private static Map<String, Object> deep(int levels, Map<String, Object> each, String within) {
    Map<String, Object> out = new HashMap<>(each);
    for (int i = 1; i < levels; i++) {
      var above = new HashMap<>(each);
      above.put(within, out);
      out = above;
    }
    return out;
  }

  private static JsonNode stateWith(Class<?> type, String route, Map<String, Object> posted) {
    try (var mateu = TestMateu.withUis(type)) {
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .serverSideType(type.getName())
                  .componentState(posted)
                  .build());
      return JSON.<JsonNode>valueToTree(answer).at("/fragments/0/state");
    }
  }

  private static List<String> keys(JsonNode state, String of) {
    var keys = new ArrayList<String>();
    state.fieldNames().forEachRemaining(keys::add);
    keys.removeIf(key -> !key.startsWith(of));
    return keys;
  }

  @ParameterizedTest(name = "{0} {1}")
  @CsvSource({"/free-form,map", "/free-form,json", "/free-form,any"})
  void freeFormDataTravelsWholeAndOnce(String route, String field) {
    var posted = deep(12, Map.of("leaf", "leaf-value"), "a");
    var state = stateWith(Free.class, route, Map.of(field, posted));
    assertThat(state.path(field)).isEqualTo(JSON.valueToTree(posted));
    assertThat(keys(state, field)).containsExactly(field);
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({"map", "json", "any"})
  void soItDoesInAWizard(String field) {
    var posted = deep(12, Map.of("leaf", "leaf-value"), "a");
    var state = stateWith(Steps.class, "/free-form-steps", Map.of("position", 0, field, posted));
    assertThat(state.path(field)).isEqualTo(JSON.valueToTree(posted));
    assertThat(keys(state, field)).containsExactly(field);
    assertThat(keys(state, "leaf")).isEmpty();
  }

  @Test
  void aDeclaredFormTravelsByItsFieldsToo() {
    var state = stateWith(Free.class, "/free-form", Map.of());
    assertThat(state.at("/part/city").asText()).isEqualTo("Palma");
    assertThat(state.path("part-city").asText()).isEqualTo("Palma");
    assertThat(state.path("note-part-city").asText()).isEqualTo("Palma");
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({"/free-form", "/free-form-steps"})
  void aFormWithinOneOfItsClassTravelsOnce(String route) {
    var type = route.equals("/free-form") ? Free.class : Steps.class;
    var posted = deep(12, Map.of("text", "said"), "about");
    var state = stateWith(type, route, Map.of("position", 0, "note", posted));
    assertThat(state.path("note-text").asText()).isEqualTo("said");
    assertThat(state.at("/note" + "/about".repeat(11) + "/text").asText()).isEqualTo("said");
    assertThat(keys(state, "note-about-")).isEmpty();
    assertThat(state.toString().length()).isLessThan(20_000);
  }
}
