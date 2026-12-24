package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** conformance/client/list-holder.json, {@code server}. */
class ListHolderSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  private static final JsonNode TABLE = table();

  public static class Room {
    public String name = "";
  }

  @UI("/list-holder")
  public static class Hotel {
    public String hotel = "H1";
    @io.mateu.uidl.annotations.DetailFormCustomisation public List<Room> rooms = new ArrayList<>();
  }

  private static JsonNode table() {
    try {
      var at = Path.of("").toAbsolutePath();
      while (!Files.exists(at.resolve("conformance/client/list-holder.json"))) {
        at = at.getParent();
      }
      return JSON.readTree(at.resolve("conformance/client/list-holder.json").toFile())
          .get("server");
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  static Stream<String> opens() {
    return StreamSupport.stream(TABLE.get("opens").spliterator(), false).map(JsonNode::asText);
  }

  static Stream<String> without() {
    return StreamSupport.stream(TABLE.get("without").spliterator(), false).map(JsonNode::asText);
  }

  private static JsonNode ask(String action, boolean named) {
    try (var mateu = TestMateu.withUis(Hotel.class)) {
      var state = new HashMap<String, Object>(Map.of("hotel", "H1"));
      if (named) {
        state.put("rooms", List.of(new HashMap<>(Map.of("name", "101", "_rowNumber", 0))));
      }
      return JSON.valueToTree(
          mateu.run(
              RunActionRqDto.builder()
                  .route("/list-holder")
                  .consumedRoute("/list-holder")
                  .serverSideType(Hotel.class.getName())
                  .actionId("rooms" + action)
                  .initiatorComponentId("x")
                  .componentState(state)
                  .parameters(
                      Map.of(
                          "_rowNumber", 0, "initiatorState", Map.of("name", "1", "_rowNumber", 0)))
                  .build()));
    }
  }

  @ParameterizedTest
  @MethodSource("opens")
  void theAnswerThatOpensTheEditorSaysWhoseItIs(String action) {
    var answer = ask(action, true);
    assertTrue(
        answer.findValues("state").stream()
            .anyMatch(state -> state.has("rooms" + TABLE.get("key").asText())),
        answer.toString());
  }

  @ParameterizedTest
  @MethodSource("without")
  void aListThatDidNotComeIsNotAnsweredEmpty(String action) {
    var answer = ask(action, false);
    assertTrue(
        answer.findValues("state").stream().noneMatch(state -> state.has("rooms")),
        answer.toString());
    assertEquals("error", answer.at("/messages/0/variant").asText(), answer.toString());
  }
}
