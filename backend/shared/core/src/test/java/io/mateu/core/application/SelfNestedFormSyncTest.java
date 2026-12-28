package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import jakarta.validation.constraints.NotEmpty;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * A nested form whose class holds one of its own class (a note, the one it answers): the page
 * loads.
 */
class SelfNestedFormSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  public static class Note {
    @NotEmpty public String text = "t";
    public Note about;
  }

  public static class Left {
    @NotEmpty public String left = "l";
    public Right right;
  }

  public static class Right {
    @NotEmpty public String back = "r";
    public Left left;
  }

  @UI("/self-nested")
  public static class Page {
    public Note note = new Note();
  }

  @UI("/mutual")
  public static class Mutual {
    public Left one = new Left();
  }

  private static JsonNode load(Class<?> type, String route, Map<String, Object> state) {
    try (var mateu = TestMateu.withUis(type)) {
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .serverSideType(type.getName())
                  .componentState(state)
                  .build()));
    }
  }

  @Test
  void aFormThatHoldsItsOwnClassLoads() {
    var answer = load(Page.class, "/self-nested", Map.of());
    assertThat(answer.at("/fragments/0/component").toString())
        .contains("note-text")
        .doesNotContain("note-about");
    assertThat(answer.at("/fragments/0/component/validations").toString())
        .contains("note-text")
        .doesNotContain("note-about");
  }

  @Test
  void whatItHoldsStillTravels() {
    var held = Map.of("text", "t", "about", Map.of("text", "the first one"));
    var answer = load(Page.class, "/self-nested", Map.of("note", held));
    assertThat(answer.at("/fragments/0/state/note/about/text").asText()).isEqualTo("the first one");
    assertThat(answer.at("/fragments/0/component").toString()).doesNotContain("note-about");
  }

  @Test
  void twoFormsThatHoldEachOtherLoad() {
    var answer = load(Mutual.class, "/mutual", Map.of());
    assertThat(answer.at("/fragments/0/component").toString())
        .contains("one-right-back")
        .doesNotContain("one-right-left");
    assertThat(answer.at("/fragments/0/component/validations").toString())
        .contains("one-right-back")
        .doesNotContain("one-right-left");
  }
}
