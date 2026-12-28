package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.UI;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** A field of type Object that holds a map opens. */
class ObjectHoldingMapSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

  @UI("/object-map")
  public static class Page {
    public Object any = new LinkedHashMap<>(Map.of("a", "b"));
  }

  @Test
  void thePageLoads() {
    try (var mateu = TestMateu.withUis(Page.class)) {
      JsonNode answer =
          JSON.valueToTree(mateu.run(RunActionRqDto.builder().route("/object-map").build()));
      assertThat(answer.at("/fragments/0/state/any/a").asText()).as("" + answer).isEqualTo("b");
    }
  }
}
