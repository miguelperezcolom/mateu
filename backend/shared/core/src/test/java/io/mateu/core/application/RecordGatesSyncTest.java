package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of {@code conformance/lists-in-tabs/record-gates.json}: a button on a crud's record
 * is enabled by the stored record, never by what the request says of it.
 */
class RecordGatesSyncTest {

  static final String OPEN = "state.status == 'open'";
  static final String NOTED = "state.note == 'ok'";
  static final String FIRST_OPEN = "selection[0].status == 'open'";
  static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  static final JsonNode SPEC = spec();
  static final List<String> RAN = new CopyOnWriteArrayList<>();
  static final Map<String, Rec> STORED = new ConcurrentSkipListMap<>();

  public static class Part {
    public String text = "";

    @Button(enabledWhen = OPEN, disabledReason = "closed")
    public void settle() {
      RAN.add("settle");
    }

    @Button(enabledWhen = NOTED, disabledReason = "closed")
    public void check() {
      RAN.add("check");
    }
  }

  public static class Rec implements Identifiable {
    public String id = "";
    @ReadOnly public String status = "closed";
    public String note = "";
    public Part part = new Part();

    @Override
    public String id() {
      return id;
    }

    @ViewToolbarButton(enabledWhen = OPEN, disabledReason = "closed")
    public void pay() {
      RAN.add("pay");
    }

    @ViewToolbarButton(enabledWhen = NOTED, disabledReason = "closed")
    public void refund() {
      RAN.add("refund");
    }

    @ViewToolbarButton
    public void touch() {
      RAN.add("touch");
    }
  }

  @UI("/gates/records")
  public static class Records extends AutoCrud<Rec> {
    @ListToolbarButton(enabledWhen = FIRST_OPEN, disabledReason = "closed")
    public void bulk() {
      RAN.add("bulk");
    }

    @Override
    public CrudStore<Rec> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Rec> findById(String id) {
          return Optional.ofNullable(STORED.get(id));
        }

        @Override
        public List<Rec> findAll() {
          return List.copyOf(STORED.values());
        }

        @Override
        public String save(Rec entity) {
          return entity.id;
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  @BeforeEach
  void clear() {
    RAN.clear();
    STORED.clear();
    store("1", "closed", "");
    store("2", "open", "ok");
  }

  private static void store(String id, String status, String note) {
    var rec = new Rec();
    rec.id = id;
    rec.status = status;
    rec.note = note;
    STORED.put(id, rec);
  }

  static Stream<Arguments> cases() {
    return StreamSupport.stream(SPEC.path("cases").spliterator(), false)
        .map(c -> Arguments.of(c.path("name").asText(), c));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  void aRecordsButtonIsEnabledByTheStoredRecord(String name, JsonNode c) {
    assertThat(SPEC.path("enabledWhen"))
        .extracting(JsonNode::asText)
        .containsExactly(OPEN, NOTED, FIRST_OPEN);
    var id = c.path("id").asText();
    var row = JSON.createObjectNode().put("id", id);
    row.setAll((ObjectNode) c.path("request"));
    var button = c.path("button").asText();
    var mateu = TestMateu.withUis(Records.class);
    var answer =
        switch (c.path("on").asText()) {
          case "view" ->
              run(
                  mateu,
                  "/gates/records/" + id,
                  Records.class.getName(),
                  "action-on-view-" + button,
                  row.put("_componentRoute", "/gates/records"));
          case "rows" -> {
            var state = JSON.createObjectNode().put("_componentRoute", "/gates/records");
            state.putArray("crud_selected_items").add(row);
            yield run(
                mateu, "/gates/records", Records.class.getName(), "action-on-row-" + button, state);
          }
          default -> {
            // the form is a page of its own, opened when the record was as the request says
            var now = STORED.get(id);
            store(id, row.path("status").asText(), row.path("note").asText());
            var route = "/gates/records/" + id + "/edit";
            var form =
                run(mateu, route, Records.class.getName(), "", JSON.createObjectNode())
                    .path("fragments")
                    .path(0);
            STORED.put(id, now);
            // what a browser holds: what the page was drawn with, and its state over it
            var state = JSON.createObjectNode();
            for (var part :
                List.of(form.path("component").path("initialData"), form.path("state"))) {
              if (part instanceof ObjectNode values) {
                state.setAll(values);
              }
            }
            assertThat(state.path("_recordId").asText()).isEqualTo(id);
            yield run(
                mateu,
                route,
                form.path("component").path("serverSideType").asText(),
                "nested-form-action-part-" + button,
                state);
          }
        };
    var said = answer.path("messages").path(0).path("text").asText();
    var then = c.path("then").asText();
    if (then.equals("runs")) {
      assertThat(RAN).as(said).containsExactly(button);
    } else {
      assertThat(said).isEqualTo(SPEC.path(then).asText());
      assertThat(RAN).isEmpty();
    }
  }

  public static class Ask
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String status = "";
  }

  public static class Closed
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @ReadOnly public String status = "closed";
    public String note = "";
  }

  public static class Ready
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @ReadOnly public String status = "open";
  }

  public static class Done
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String text = "";
  }

  public static class Coded
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @ReadOnly public String status = "open";

    public io.mateu.uidl.fluent.Component go =
        io.mateu.uidl.data.Button.builder()
            .label("Go")
            .actionId("go")
            .enabledWhen("state.status == 'open'")
            .build();
  }

  public static class Plain
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String other = "";
  }

  public static class Worked
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @ReadOnly public String status = "";
    public String other = "";
  }

  /** What the first step says decides on the second, which has no such field. */
  @UI("/gates/guided-before")
  public static class Before extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Closed closed = new Closed();
    public Plain plain = new Plain();
    public Done done = new Done();

    @io.mateu.uidl.annotations.WizardCompletionAction
    @io.mateu.uidl.annotations.Toolbar(enabledWhen = "state.status == 'open'")
    public void pay() {
      RAN.add("before");
    }
  }

  /** Its second step says what the wizard makes of the first one. */
  @UI("/gates/guided-worked")
  public static class ByNext extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Ask ask = new Ask();
    public Worked worked = new Worked();
    public Done done = new Done();

    @Override
    public Object beforeStepNavigate(
        String from, String to, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      if ("worked".equals(to)) {
        worked.status = "yes".equals(ask.status) ? "open" : "closed";
      }
      return null;
    }

    @io.mateu.uidl.annotations.WizardCompletionAction
    @io.mateu.uidl.annotations.Toolbar(enabledWhen = "state.status == 'open'")
    public void pay() {
      RAN.add("worked");
    }
  }

  @UI("/gates/guided-coded")
  public static class ByCode extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Ask ask = new Ask();
    public Coded coded = new Coded();
    public Done done = new Done();
  }

  @UI("/gates/guided")
  public static class Guided extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Ask ask = new Ask();
    public Closed closed = new Closed();
    public Done done = new Done();

    @io.mateu.uidl.annotations.WizardCompletionAction
    @io.mateu.uidl.annotations.Toolbar(enabledWhen = "state.status == 'open'")
    public void pay() {
      RAN.add("closed");
    }
  }

  @UI("/gates/guided-open")
  public static class Open extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public Ask ask = new Ask();
    public Ready ready = new Ready();
    public Done done = new Done();

    @io.mateu.uidl.annotations.WizardCompletionAction
    @io.mateu.uidl.annotations.Toolbar(enabledWhen = "state.status == 'open'")
    public void pay() {
      RAN.add("open");
    }
  }

  @UI("/gates/master")
  public static class Master
      extends io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView {
    @ReadOnly public String status = "closed";

    @io.mateu.uidl.annotations.DetailPart public String note = "";

    @Override
    protected void load(io.mateu.uidl.interfaces.HttpRequest httpRequest) {}

    @io.mateu.uidl.annotations.Toolbar(enabledWhen = OPEN, disabledReason = "closed")
    public void pay() {
      RAN.add("pay");
    }

    @io.mateu.uidl.annotations.Toolbar
    public Object reopen() {
      status = "open";
      return this;
    }
  }

  /**
   * A page built as the hosts of lists are is a page all the same: what its user cannot edit is not
   * the request's to say.
   */
  @org.junit.jupiter.api.Test
  void aMasterDetailIsAPage() {
    var mateu = TestMateu.withUis(Master.class);
    var drawn = stateOf(run(mateu, "/gates/master", Master.class.getName(), "", empty()));
    var bare = drawn.deepCopy();
    bare.remove("_pageSeal");
    for (var state :
        List.of(
            drawn,
            drawn.deepCopy().put("status", "open"),
            bare.put("status", "open"),
            empty().put("status", "open"))) {
      run(mateu, "/gates/master", Master.class.getName(), "pay", state);
      assertThat(RAN).as(state.toString()).isEmpty();
    }
    var reopened = stateOf(run(mateu, "/gates/master", Master.class.getName(), "reopen", drawn));
    run(mateu, "/gates/master", Master.class.getName(), "pay", reopened);
    assertThat(RAN).containsExactly("pay");
  }

  /** So does a wizard's completion: its step's fields travel flat, beside the wizard's own. */
  @org.junit.jupiter.api.Test
  void aWizardsStepIsOfItsPage() {
    var mateu = TestMateu.withUis(Guided.class, Open.class);
    for (var type : List.of(Guided.class, Open.class)) {
      var route = type.getAnnotation(UI.class).value();
      var first = stateOf(run(mateu, route, type.getName(), "", empty()));
      var second = stateOf(run(mateu, route, type.getName(), "next", first));
      assertThat(second.path("position").asInt()).isEqualTo(1);
      if (type == Open.class) {
        run(mateu, route, type.getName(), "pay", second);
        assertThat(RAN).containsExactly("open");
        continue;
      }
      var bare = second.deepCopy();
      bare.remove("_pageSeal");
      for (var state :
          List.of(
              second,
              second.deepCopy().put("status", "open"),
              second.deepCopy().put("status", "open").put("position", 0),
              bare.put("status", "open"),
              empty().put("status", "open").put("position", 1))) {
        run(mateu, route, type.getName(), "pay", state);
        assertThat(RAN).as(state.toString()).isEmpty();
      }
    }
  }

  /**
   * Whoever declares the condition: past the first step, the page must be able to say where it is.
   */
  @org.junit.jupiter.api.Test
  void everyWizardSaysWhichStepItIsOn() {
    var mateu = TestMateu.withUis(ByCode.class);
    var type = ByCode.class.getName();
    var first = stateOf(run(mateu, "/gates/guided-coded", type, "", empty()));
    var second = stateOf(run(mateu, "/gates/guided-coded", type, "next", first));
    assertThat(second.path("position").asInt()).isEqualTo(1);
    assertThat(second.path("_pageSeal").asText()).isNotEmpty();
    assertThat(run(mateu, "/gates/guided-coded", type, "go", second).toString())
        .doesNotContain("out of date");
  }

  /** What an earlier step says is the server's to say on every later one. */
  @org.junit.jupiter.api.Test
  void anEarlierStepIsOfItsPageToo() {
    var mateu = TestMateu.withUis(Before.class);
    var type = Before.class.getName();
    var first = stateOf(run(mateu, "/gates/guided-before", type, "", empty()));
    var second = stateOf(run(mateu, "/gates/guided-before", type, "next", first));
    assertThat(second.path("position").asInt()).isEqualTo(1);
    var bare = second.deepCopy();
    bare.remove("_pageSeal");
    var states = new java.util.ArrayList<ObjectNode>();
    for (var held : List.of(second, bare)) {
      states.add(held);
      states.add(held.deepCopy().put("status", "open"));
      states.add(held.deepCopy().put("status", "open").put("position", 0));
      states.add(held.deepCopy().put("status", "open").put("position", "x"));
      states.add(held.deepCopy().put("status", "open").put("position", 9));
      states.add(held.deepCopy().put("closed-status", "open").put("status", "open"));
    }
    for (var state : states) {
      try {
        run(mateu, "/gates/guided-before", type, "pay", state);
      } catch (RuntimeException refused) {
        // as good as a refusal in words
      }
      assertThat(RAN).as(state.toString()).isEmpty();
    }
  }

  /** What the wizard made of what the user typed is its own to say: forward, back and again. */
  @org.junit.jupiter.api.Test
  void whatAWizardWorksOutBetweenStepsIsItsOwn() {
    var mateu = TestMateu.withUis(ByNext.class);
    var type = ByNext.class.getName();
    var route = "/gates/guided-worked";
    var first = stateOf(run(mateu, route, type, "", empty()));
    var no = stateOf(run(mateu, route, type, "next", first.deepCopy().put("status", "no")));
    assertThat(no.path("worked").path("status").asText()).isEqualTo("closed");
    run(mateu, route, type, "pay", no);
    run(mateu, route, type, "pay", no.deepCopy().put("status", "open"));
    assertThat(RAN).isEmpty();
    var back = stateOf(run(mateu, route, type, "back", no));
    assertThat(back.path("position").asInt()).isZero();
    var yes = stateOf(run(mateu, route, type, "next", back.deepCopy().put("status", "yes")));
    assertThat(yes.path("worked").path("status").asText()).isEqualTo("open");
    run(mateu, route, type, "pay", yes);
    assertThat(RAN).containsExactly("worked");
  }

  private static ObjectNode empty() {
    return JSON.createObjectNode();
  }

  /** What a browser holds: what the page was drawn with, and its state over it. */
  private static ObjectNode stateOf(JsonNode answer) {
    var first = answer.path("fragments").path(0);
    var state = empty();
    for (var part : List.of(first.path("component").path("initialData"), first.path("state"))) {
      if (part instanceof ObjectNode values) {
        state.setAll(values);
      }
    }
    return state;
  }

  @SuppressWarnings("unchecked")
  private static JsonNode run(
      TestMateu mateu, String route, String type, String action, ObjectNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route.startsWith("/gates/records") ? "/gates/records" : route)
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build()));
  }

  private static JsonNode spec() {
    var dir = Path.of("").toAbsolutePath();
    while (!dir.resolve("conformance/lists-in-tabs").toFile().isDirectory()) {
      dir = dir.getParent();
    }
    try {
      return JSON.readTree(dir.resolve("conformance/lists-in-tabs/record-gates.json").toFile());
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
