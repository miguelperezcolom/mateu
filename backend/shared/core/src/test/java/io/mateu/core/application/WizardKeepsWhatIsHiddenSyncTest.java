package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.annotations.WizardLayout;
import io.mateu.uidl.annotations.WizardLayoutMode;
import io.mateu.uidl.data.Message;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** {@code conformance/who-sees-what/places.json}, {@code wizard}. */
class WizardKeepsWhatIsHiddenSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());
  private static final JsonNode TABLE = table();

  // ── the rules in files ─────────────────────────────────────────────────────────────────────

  /** Its text is its author's. */
  public static class Labelled {
    public String label = "n7";

    @EyesOnly(roles = "boss")
    public String own = "own-7";

    @Override
    public String toString() {
      return "Named " + label;
    }
  }

  @lombok.ToString
  public static class Held {
    public String open = "";
    public String own = "own-new";
    public String fixed = "fixed-new";

    static Held seven() {
      var held = new Held();
      held.open = "o7";
      held.own = "own-7";
      held.fixed = "fixed-7";
      return held;
    }
  }

  public static class First implements WizardStep {
    public String name = "one";
    public String mark = "mark-7";
    public Held held = Held.seven();
    public Labelled named = new Labelled();
  }

  public static class Second implements WizardStep {
    public String more = "more";
  }

  public static class Done implements WizardStep {
    public String thanks = "thanks";
  }

  @UI("/w-files-steps")
  public static class Filed extends Wizard {
    public First first = new First();
    public Second second = new Second();
    public Done done = new Done();

    @WizardCompletionAction
    public Object finish() {
      return new Message(
          "finished "
              + first.mark
              + "|"
              + first.held.open
              + "/"
              + first.held.own
              + "/"
              + first.held.fixed
              + ".");
    }
  }

  @UI("/w-files-accumulative")
  @WizardLayout(WizardLayoutMode.ACCUMULATIVE)
  public static class FiledSoFar extends Filed {}

  // ── the rules in the classes ───────────────────────────────────────────────────────────────

  @lombok.ToString
  public static class CodedHeld {
    public String open = "";

    @EyesOnly(roles = "boss")
    public String own = "own-new";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "fixed-new";
  }

  public static class CodedFirst implements WizardStep {
    public String name = "one";

    @EyesOnly(roles = "boss")
    public String mark;

    public CodedHeld held;
    public Labelled named = new Labelled();
  }

  /** The page fills its step in, and not the step itself. */
  @UI("/w-code-steps")
  public static class Coded extends Wizard {
    public CodedFirst first = first();
    public Second second = new Second();
    public Done done = new Done();

    private static CodedFirst first() {
      var first = new CodedFirst();
      first.mark = "mark-7";
      first.held = new CodedHeld();
      first.held.open = "o7";
      first.held.own = "own-7";
      first.held.fixed = "fixed-7";
      return first;
    }

    @WizardCompletionAction
    public Object finish() {
      return new Message(
          "finished "
              + first.mark
              + "|"
              + first.held.open
              + "/"
              + first.held.own
              + "/"
              + first.held.fixed
              + ".");
    }
  }

  @UI("/w-code-accumulative")
  @WizardLayout(WizardLayoutMode.ACCUMULATIVE)
  public static class CodedSoFar extends Coded {}

  // ───────────────────────────────────────────────────────────────────────────────────────────

  private static JsonNode table() {
    try {
      var root = Path.of("").toAbsolutePath();
      while (!Files.exists(root.resolve("conformance"))) {
        root = root.getParent();
      }
      return JSON.readTree(root.resolve("conformance/who-sees-what/places.json").toFile())
          .get("wizard");
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  static Stream<Arguments> cases() {
    var out = new ArrayList<Arguments>();
    for (var where : List.of("files", "code")) {
      for (var layout : TABLE.get("layouts")) {
        for (var role : List.of("staff", "boss")) {
          for (var one : TABLE.get("cases")) {
            if (role.equals("staff") || !one.has("forged")) {
              out.add(Arguments.of(where, layout.asText(), role, one.get("case").asText(), one));
            }
          }
        }
      }
    }
    return out.stream();
  }

  @TempDir Path dir;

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
        if (one.isObject() && one.has("position")) {
          state.removeAll();
          state.setAll((ObjectNode) one.deepCopy());
        }
      }
    }
  }

  /** What the form of the step says of the object, in each of the ways a client says it. */
  private static void say(ObjectNode state, String field, String value) {
    for (var one : state.findParents("held")) {
      if (one.get("held") instanceof ObjectNode held) {
        held.put(field, value);
      }
      if (field.equals("own")) {
        ((ObjectNode) one).put("mark", value);
      }
    }
    if (state.has("held")) {
      state.put("held-" + field, value);
    }
    if (state.has(field)) {
      state.put(field, value);
    }
  }

  @ParameterizedTest(name = "{0} {1} {2}: {3}")
  @MethodSource("cases")
  void aWizardKeepsWhatItsUserIsNotShown(
      String where, String layout, String role, String name, JsonNode one) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    io.mateu.core.infra.security.ClientLockedFields.reset();
    var files = new HashMap<String, String>();
    if (where.equals("files")) {
      TABLE
          .get("files")
          .fields()
          .forEachRemaining(
              f ->
                  files.put(
                      f.getKey(),
                      f.getValue()
                          .asText()
                          .replace("{step}", First.class.getName())
                          .replace("{held}", Held.class.getName())));
    }
    SpecsDir.write(dir, files);
    var soFar = layout.equals("ACCUMULATIVE");
    Class<?> type =
        where.equals("files")
            ? soFar ? FiledSoFar.class : Filed.class
            : soFar ? CodedSoFar.class : Coded.class;
    var route = "/w-" + where + "-" + layout.toLowerCase();
    var staff = role.equals("staff");
    SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(type)) {
            var state = JSON.createObjectNode();
            var answer = ask(mateu, role, route, type, "", state);
            take(answer, state);
            assertTrue(state.has("position"), answer.toString());
            if (one.has("changes")) {
              say(state, "open", one.get("changes").asText());
            }
            for (var action : one.get("walk")) {
              if (staff) {
                for (var hidden : TABLE.get("hidden")) {
                  assertTrue(
                      !answer.toString().contains(hidden.asText()),
                      "before " + action + ": " + answer);
                }
              }
              if (one.has("forged")) {
                say(state, "own", "forged");
                say(state, "fixed", "forged");
              }
              answer = ask(mateu, role, route, type, action.asText(), state);
              take(answer, state);
              if (!staff && soFar && action.asText().equals("next")) {
                assertTrue(answer.toString().contains("mark-7"), answer.toString());
                assertTrue(
                    answer.toString().contains("own=own-7, fixed=fixed-7"), answer.toString());
              }
              if (soFar && action.asText().equals("next")) {
                assertTrue(answer.toString().contains("Named n7"), answer.toString());
              }
            }
            var finished = "finished " + one.get("finished").asText() + ".";
            assertTrue(answer.toString().contains(finished), finished + " in " + answer);
          }
          return null;
        });
  }
}
