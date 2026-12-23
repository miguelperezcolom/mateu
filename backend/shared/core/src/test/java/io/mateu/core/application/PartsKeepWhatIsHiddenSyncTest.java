package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.annotations.WizardLayout;
import io.mateu.uidl.annotations.WizardLayoutMode;
import io.mateu.uidl.data.Message;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * What a page or a wizard's step holds, in whatever it holds it, keeps what its user is not shown
 * and may not change.
 */
class PartsKeepWhatIsHiddenSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper().findAndRegisterModules().disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @lombok.ToString
  public static class Part {
    public String open = "";

    @EyesOnly(roles = "boss")
    public String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "fixed-new";

    static Part of(String id) {
      var part = new Part();
      part.open = "o" + id;
      part.own = "own-" + id;
      part.fixed = "fixed-" + id;
      return part;
    }
  }

  static String said(Object value) {
    if (value instanceof Part part) {
      return part.open + "/" + part.own + "/" + part.fixed;
    }
    if (value instanceof Optional<?> optional) {
      return said(optional.orElse(null));
    }
    if (value instanceof Map<?, ?> map) {
      return "map " + map.values().stream().map(PartsKeepWhatIsHiddenSyncTest::said).toList();
    }
    if (value instanceof List<?> list) {
      return list.stream().map(PartsKeepWhatIsHiddenSyncTest::said).toList().toString();
    }
    return "NOT A PART: " + value;
  }

  private static Map<String, Part> keyed() {
    var out = new LinkedHashMap<String, Part>();
    out.put("k", Part.of("5"));
    return out;
  }

  private static List<Part> parts() {
    return new ArrayList<>(List.of(Part.of("1"), Part.of("2"), Part.of("3")));
  }

  static final String WHOLE =
      "o4/own-4/fixed-4 map [o5/own-5/fixed-5] o6/own-6/fixed-6"
          + " [o1/own-1/fixed-1, o2/own-2/fixed-2, o3/own-3/fixed-3]";

  public static class Holder implements WizardStep {
    public String name = "one";
    public Object any = Part.of("4");
    public Map<String, Part> keyed = keyed();
    public Optional<Part> maybe = Optional.of(Part.of("6"));
    public List<Part> parts = parts();

    String whole() {
      return said(any) + " " + said(keyed) + " " + said(maybe) + " " + said(parts);
    }
  }

  public record Recorded(
      String name, Object any, Map<String, Part> keyed, Optional<Part> maybe, List<Part> parts)
      implements WizardStep {
    String whole() {
      return said(any) + " " + said(keyed) + " " + said(maybe) + " " + said(parts);
    }
  }

  public static class Second implements WizardStep {
    public String more = "more";
  }

  public static class Done implements WizardStep {
    public String thanks = "thanks";
  }

  @UI("/parts-class")
  @WizardLayout(WizardLayoutMode.ACCUMULATIVE)
  public static class ClassSteps extends Wizard {
    public Holder first = new Holder();
    public Second second = new Second();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return new Message("finished " + first.whole());
    }
  }

  @UI("/parts-record")
  @WizardLayout(WizardLayoutMode.ACCUMULATIVE)
  public static class RecordSteps extends Wizard {
    public Recorded first =
        new Recorded("one", Part.of("4"), keyed(), Optional.of(Part.of("6")), parts());
    public Second second = new Second();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return new Message("finished " + first.whole());
    }
  }

  @UI("/parts-page")
  public static class PartsPage extends Holder {
    @Button
    public Object finish() {
      return new Message("finished " + whole());
    }
  }

  private static JsonNode ask(
      TestMateu mateu, String role, String route, Class<?> type, String action, JsonNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(type.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  private static void take(JsonNode answer, ObjectNode state) {
    for (var key : List.of("initialData", "state")) {
      for (var one : answer.findValues(key)) {
        if (one.isObject() && (one.has("position") || one.has("parts"))) {
          state.removeAll();
          state.setAll((ObjectNode) one.deepCopy());
        }
      }
    }
  }

  @ParameterizedTest(name = "{0} {1} changed: {2}")
  @CsvSource({
    "class,staff,false", "class,boss,false", "class,staff,true",
    "record,staff,false", "record,boss,false", "record,staff,true",
    "page,staff,false", "page,boss,false", "page,staff,true",
  })
  void whatIsHeldIsKept(String kind, String role, boolean changed) {
    var type =
        kind.equals("class")
            ? ClassSteps.class
            : kind.equals("record") ? RecordSteps.class : PartsPage.class;
    try (var mateu = TestMateu.withUis(type)) {
      var state = JSON.createObjectNode();
      var route = "/parts-" + kind;
      var answer = ask(mateu, role, route, type, "", state);
      take(answer, state);
      if (changed) {
        // one row of a list that says no id
        for (var parts : state.findValues("parts")) {
          if (parts.isArray() && parts.size() == 3) {
            ((ObjectNode) parts.get(1)).put("open", "changed").put("fixed", "forged");
          }
        }
      }
      var walk =
          kind.equals("page") ? List.of("finish") : List.of("next", "back", "next", "finish");
      for (var action : walk) {
        if (role.equals("staff")) {
          assertTrue(!answer.toString().contains("own-"), "before " + action + ": " + answer);
        }
        answer = ask(mateu, role, route, type, action, state);
        take(answer, state);
      }
      var texts = answer.findValues("text").stream().map(JsonNode::asText).toList();
      assertEquals(
          "finished "
              + (!changed
                  ? WHOLE
                  // an ordinary page has only what it was made with: another row is not one of its
                  : kind.equals("page")
                      ? WHOLE.replace("o2/own-2/fixed-2", "changed/own-new/fixed-new")
                      : WHOLE.replace("o2/", "changed/")),
          texts.stream().filter(one -> one.startsWith("finished")).findFirst().orElse("" + answer));
    }
  }
}
