package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
import io.mateu.uidl.data.Message;
import java.lang.reflect.ParameterizedType;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * Whatever a page holds an object in, one that the page loads in its place has nothing of the
 * first. The cases are the fields of the page: a new way to hold one is a new field here.
 */
class HeldManySyncTest {

  public static class Plain {
    public String name;

    @EyesOnly(roles = "boss")
    public String pin = "none";

    @ReadOnlyUnless(roles = "boss")
    public String lock = "free";

    static Plain of(String name) {
      var plain = new Plain();
      plain.name = name;
      plain.pin = "HUSH-" + name;
      plain.lock = "L-" + name;
      return plain;
    }

    @Override
    public String toString() {
      return name + "/" + pin + "/" + lock;
    }
  }

  public static class Coded extends Plain {
    @EyesOnly(roles = "boss")
    public Long id;

    static Coded coded(String name) {
      var coded = new Coded();
      coded.id = 1L;
      coded.name = name;
      coded.pin = "HUSH-" + name;
      coded.lock = "L-" + name;
      return coded;
    }

    @Override
    public String toString() {
      return id + "/" + super.toString();
    }
  }

  public static class Box {
    public String label = "b";
    public Plain plain = Plain.of("Ana");
    public Coded coded = Coded.coded("Ana");

    @Override
    public String toString() {
      return plain + "," + coded;
    }
  }

  @UI("/held-in")
  public static class Page {
    public Plain plain = Plain.of("Ana");
    public Coded coded = Coded.coded("Ana");
    public List<Plain> plainList = new ArrayList<>(List.of(Plain.of("Ana")));
    public List<Coded> codedList = new ArrayList<>(List.of(Coded.coded("Ana")));
    public Map<String, Plain> plainMap = new LinkedHashMap<>(Map.of("k", Plain.of("Ana")));
    public Map<String, Coded> codedMap = new LinkedHashMap<>(Map.of("k", Coded.coded("Ana")));
    public Optional<Plain> plainOptional = Optional.of(Plain.of("Ana"));
    public Optional<Coded> codedOptional = Optional.of(Coded.coded("Ana"));
    public Object plainObject = Plain.of("Ana");
    public Object codedObject = Coded.coded("Ana");
    public Plain plainOfAnother = Coded.coded("Ana"); // what it is of is not what is declared
    public Box box = new Box();

    @Button
    public void take() throws Exception {
      var out = new HashMap<String, String>();
      for (var field : Page.class.getFields()) {
        out.put(field.getName(), String.valueOf(field.get(this)));
      }
      seen = out;
    }
  }

  static Map<String, String> seen;

  static Stream<Arguments> cases() {
    return Arrays.stream(Page.class.getFields())
        .flatMap(
            field ->
                Stream.of(
                        "untouched",
                        "typed",
                        "loaded",
                        "loaded and typed",
                        "forged",
                        "loaded and forged")
                    .map(how -> Arguments.of(field.getName(), how)));
  }

  @ParameterizedTest(name = "{0} {1}")
  @MethodSource("cases")
  void nothingOfTheFirstIsInAnother(String name, String how) throws Exception {
    var field = Page.class.getField(name);
    var loaded = how.startsWith("loaded");
    var who = loaded ? "Cid" : "Ana";
    var one = new HashMap<String, Object>(Map.of("name", who, "lock", "L-" + who));
    if (how.endsWith("forged")) {
      one.put("pin", "FORGED");
      one.put("id", 99);
    }
    var state = new HashMap<String, Object>();
    var typed = name + "-name";
    if (List.class.equals(field.getType())) {
      state.put(name, List.of(one));
    } else if (Map.class.equals(field.getType())) {
      state.put(name, Map.of("k", one));
    } else if (Box.class.equals(field.getType())) {
      state.put(name, Map.of("label", "b", "plain", one, "coded", one));
      typed = name + "-coded-name";
    } else {
      state.put(name, one);
    }
    // what is in a list or a map has no input of its own in the page
    var hasInput =
        !(field.getGenericType() instanceof ParameterizedType)
            || Optional.class.equals(field.getType());
    if (how.endsWith("typed") && hasInput) {
      state.put(typed, "Eve");
    }
    seen = null;
    try (var mateu = TestMateu.withUis(Page.class)) {
      mateu.run(
          RunActionRqDto.builder()
              .route("/held-in")
              .consumedRoute("/held-in")
              .serverSideType(Page.class.getName())
              .actionId("take")
              .initiatorComponentId("x")
              .componentState(state)
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles("staff"));
    }
    var is = seen.get(name);
    assertTrue(!is.contains("FORGED") && !is.contains("99"), is);
    assertEquals(loaded ? 0 : name.equals("box") ? 2 : 1, is.split("HUSH-Ana", -1).length - 1, is);
    if (name.startsWith("coded") || name.equals("box")) {
      assertEquals(!loaded, is.contains("1/"), is);
    }
    if (how.endsWith("typed") && hasInput) {
      assertTrue(is.contains("Eve"), is);
    }
  }

  // ── lists ─────────────────────────────────────────────────────────────────────────────────

  static List<String> made;

  private static <T extends Plain> List<T> rows(java.util.function.Function<String, T> maker) {
    var out = new ArrayList<T>();
    for (var row : made) {
      var one = maker.apply(row.split(":")[0]);
      one.pin = "HUSH-" + row.split(":")[1];
      one.lock = "L";
      if (one instanceof Coded coded) {
        coded.id = Long.valueOf(row.split(":")[1]);
      }
      out.add(one);
    }
    return out;
  }

  public static class Lists implements WizardStep {
    public List<Plain> plain = rows(Plain::of);
    public List<Coded> coded = rows(Coded::coded);
  }

  @UI("/lists-page")
  public static class ListsPage extends Lists {
    @Button
    public void take() {
      seen = Map.of("plain", "" + plain, "coded", "" + coded);
    }
  }

  public static class Last implements WizardStep {
    public String note = "";
  }

  @UI("/lists-steps")
  public static class ListsSteps extends Wizard {
    public Lists first = new Lists();
    public Last last = new Last();

    @WizardCompletionAction
    public Object take() {
      seen = Map.of("plain", "" + first.plain, "coded", "" + first.coded);
      return new Message("finished");
    }
  }

  /** {@code made}: the rows of the page, with what each hides; {@code is}: what each one has. */
  @ParameterizedTest(name = "{0}: {1} -> {2}")
  @CsvSource({
    "same 1,A:1,A,1",
    "edited or replaced 1,A:1,Z,-",
    "added to 1,A:1,A B,1 -",
    "added before 1,A:1,B A,- 1",
    "same 2,A:1 B:2,A B,1 2",
    "moved 2,A:1 B:2,B A,2 1",
    "edited 2,A:1 B:2,A Z,1 -",
    "replaced 2,A:1 B:2,Y Z,- -",
    "removed 2,A:1 B:2,B,2",
    "same 3,A:1 B:2 C:3,A B C,1 2 3",
    "moved 3,A:1 B:2 C:3,C A B,3 1 2",
    "edited 3,A:1 B:2 C:3,A Z C,1 - 3",
    "replaced 3,A:1 B:2 C:3,X Y Z,- - -",
    "removed 3,A:1 B:2 C:3,A C,1 3",
    "added 3,A:1 B:2 C:3,A B C D,1 2 3 -",
    "removed and edited 3,A:1 B:2 C:3,Z C,- 3",
    "one twice,A:1 B:2,A A,1 -",
    "alike same,A:1 A:2,A A,- -",
    "alike 3,A:1 B:2 A:3,A B A,- 2 -",
    "alike and hide the same,A:1 A:1,A A,1 1",
    "alike and hide the same 3,A:1 A:1 B:2,B A A,2 1 1",
    "one more than hide the same,A:1 A:1,A A A,1 1 -",
    "alike and another edited,A:1 A:2 B:3,A A Z,- - -",
    "alike removed,A:1 A:2,A,-",
    "alike moved,A:1 A:2 B:3,B A A,3 - -",
    "alike added,A:1 A:2,A A A,- - -",
    "none left,A:1,'',''",
  })
  void aRowHasOnlyWhatIsIts(String name, String before, String sent, String is) {
    made = List.of(before.split(" "));
    var state = new HashMap<String, Object>();
    var rows =
        sent.isEmpty()
            ? List.of()
            : Arrays.stream(sent.split(" "))
                .map(row -> (Object) Map.of("name", row, "lock", "L"))
                .toList();
    state.put("plain", rows);
    state.put("coded", rows);
    for (var type : List.of(ListsPage.class, ListsSteps.class)) {
      var page = type.equals(ListsPage.class);
      if (!page) {
        state.put("position", 0);
      }
      seen = null;
      try (var mateu = TestMateu.withUis(type)) {
        mateu.run(
            RunActionRqDto.builder()
                .route(type.getAnnotation(UI.class).value())
                .consumedRoute(type.getAnnotation(UI.class).value())
                .serverSideType(type.getName())
                .actionId("take")
                .initiatorComponentId("x")
                .componentState(new HashMap<>(state))
                .parameters(Map.of())
                .build(),
            TestIdentities.headersWithRoles("staff"));
      }
      var plain = new ArrayList<String>();
      var coded = new ArrayList<String>();
      var names = sent.isEmpty() ? new String[0] : sent.split(" ");
      for (int i = 0; i < names.length; i++) {
        var hides = is.split(" ")[i];
        var none = hides.equals("-");
        plain.add(names[i] + (none ? "/none/free" : "/HUSH-" + hides + "/L"));
        coded.add((none ? "null/" : hides + "/") + plain.get(i));
      }
      if (page) { // in a wizard one with no id is the step's: see PartsKeepWhatIsHiddenSyncTest
        assertEquals("" + plain, seen.get("plain"), name);
      }
      assertEquals("" + coded, seen.get("coded"), name + " " + type.getSimpleName());
    }
  }
}
