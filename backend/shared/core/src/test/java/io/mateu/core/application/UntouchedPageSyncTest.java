package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import jakarta.persistence.ManyToOne;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** An object that comes back as the page drew it is the page's, whatever its fields are of. */
class UntouchedPageSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public enum Kind {
    ONE,
    TWO
  }

  public static class Inner {
    public String zone = "z";
    public LocalDate since = LocalDate.of(2026, 1, 2);
  }

  public static class Rich {
    @EyesOnly(roles = "boss")
    public Long id;

    public String name;
    public String nothing;
    public String empty;
    public LocalDate day;
    public LocalDateTime at;
    public LocalTime hour;
    public BigDecimal price;
    public double ratio;
    public Integer count;
    public int zero;
    public boolean yes;
    public boolean no;
    public Kind kind;
    public List<String> tags;
    public Inner inner;

    @EyesOnly(roles = "boss")
    public String credit = "none";

    @io.mateu.uidl.annotations.ReadOnlyUnless(roles = "boss")
    public String lock = "free";

    static Rich ana() {
      var ana = new Rich();
      ana.id = 1L;
      ana.name = "Ana";
      ana.empty = "";
      ana.day = LocalDate.of(2026, 1, 2);
      ana.at = LocalDateTime.of(2026, 1, 2, 10, 0);
      ana.hour = LocalTime.of(9, 0);
      ana.price = new BigDecimal("10.50");
      ana.ratio = 2.0;
      ana.count = 3;
      ana.yes = true;
      ana.kind = Kind.TWO;
      ana.tags = List.of("a", "b");
      ana.inner = new Inner();
      ana.credit = "HUSH1";
      ana.lock = "L1";
      return ana;
    }

    @Override
    public String toString() {
      return id
          + "/"
          + name
          + "/"
          + day
          + "/"
          + price.stripTrailingZeros()
          + "/"
          + kind
          + "/"
          + credit;
    }
  }

  static Object seen;

  @UI("/rich")
  public static class Page {
    public Rich part = Rich.ana();
    @ManyToOne public Rich relation = Rich.ana();

    @Button
    public void take() {
      seen = part + " " + relation;
    }
  }

  @UI("/rich-again")
  public static class Again extends Page {
    @Button
    public Object again() {
      return this;
    }
  }

  /** What the page draws after an edit is no longer what it was made with. */
  @ParameterizedTest(name = "{0}")
  @CsvSource({"nothing,1/Ana/HUSH1", "typed,null/Eve/none"})
  @SuppressWarnings("unchecked")
  void drawnAgain(String what, String is) throws Exception {
    try (var mateu = TestMateu.withUis(Again.class)) {
      var state = JSON.createObjectNode();
      for (var action : List.of("", "again", "take")) {
        if (action.equals("again") && what.equals("typed")) {
          state.put("part-name", "Eve").put("relation-name", "Eve");
        }
        seen = null;
        var answer =
            JSON.<JsonNode>valueToTree(
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/rich-again")
                        .consumedRoute("/rich-again")
                        .serverSideType(Again.class.getName())
                        .actionId(action)
                        .initiatorComponentId("x")
                        .componentState(JSON.convertValue(state, Map.class))
                        .parameters(Map.of())
                        .build(),
                    TestIdentities.headersWithRoles("staff")));
        System.out.println("REDRAW " + what + " " + action + " sent=" + state + " seen=" + seen);
        for (var key : List.of("initialData", "state")) {
          for (var one : answer.findValues(key)) {
            if (one.has("part")) {
              state.setAll((ObjectNode) one.deepCopy());
            }
          }
        }
      }
      var both = String.valueOf(seen).split(" ");
      for (var one : both) {
        var parts = one.split("/");
        assertEquals(is, parts[0] + "/" + parts[1] + "/" + parts[parts.length - 1]);
      }
    }
  }

  private static JsonNode run(TestMateu mateu, String action, Map<String, Object> state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route("/rich")
                .consumedRoute("/rich")
                .serverSideType(Page.class.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(state)
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles("staff")));
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({
    "nothing,,Ana",
    "name,Zoe,Zoe",
    "price,10.5,Ana",
    "at,2026-01-02T10:00:00,Ana",
    "count,3,Ana",
  })
  @SuppressWarnings("unchecked")
  void isTheOneThePageHas(String written, String value, String name) throws Exception {
    try (var mateu = TestMateu.withUis(Page.class)) {
      ObjectNode state = null;
      var opened = run(mateu, "", Map.of());
      for (var key : List.of("initialData", "state")) {
        for (var one : opened.findValues(key)) {
          if (one.has("part")) {
            state = one.deepCopy();
          }
        }
      }
      assertTrue(state != null && !state.toString().contains("HUSH"), "" + opened);
      for (var field : List.of("part", "relation")) {
        if (written.equals("name")) {
          state.put(field + "-name", value);
        } else if (value != null) {
          // another way to write the same
          ((ObjectNode) state.get(field)).put(written, value);
        }
      }
      seen = null;
      var answer = run(mateu, "take", JSON.convertValue(state, Map.class));
      var is = "1/" + name + "/2026-01-02/10.5/TWO/HUSH1";
      assertEquals(is + " " + is, seen, state + " " + answer);
    }
  }
}
