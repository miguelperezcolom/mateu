package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * What the layout file of a class says of its fields holds for its objects whatever holds them: a
 * record being saved, a row, a step, another view. As with the annotations, which each case is also
 * asked with.
 */
class ClassLayoutFileInsideSyncTest {

  static final List<String> SAVED = new ArrayList<>();

  @UISpec("specs/ui/file.yaml")
  public static class FileGuest implements Identifiable {
    public String id = "1";
    public String open = "OPENVAL";
    public String own = "HUSH-own";
    public String fixed = "server";

    public String id() {
      return id;
    }
  }

  public static class NotedGuest implements Identifiable {
    public String id = "1";
    public String open = "OPENVAL";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "server";

    public String id() {
      return id;
    }
  }

  @UISpec("specs/ui/file.yaml")
  public record FileRecord(String id, String open, String own, String fixed)
      implements Identifiable {}

  public record NotedRecord(
      String id,
      String open,
      @EyesOnly(roles = "boss") String own,
      @ReadOnlyUnless(roles = "boss") String fixed)
      implements Identifiable {}

  static <T extends Identifiable> CrudStore<T> storeOf(
      T one, java.util.function.Function<T, String> said) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.of(one);
      }

      @Override
      public String save(T saved) {
        SAVED.add(said.apply(saved));
        return "1";
      }

      @Override
      public List<T> findAll() {
        return List.of(one);
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/file-guests")
  public static class FileGuests extends AutoCrud<FileGuest> {
    @Override
    public CrudStore<FileGuest> store() {
      return storeOf(new FileGuest(), g -> g.open + "/" + g.own + "/" + g.fixed);
    }
  }

  @UI("/noted-guests")
  public static class NotedGuests extends AutoCrud<NotedGuest> {
    @Override
    public CrudStore<NotedGuest> store() {
      return storeOf(new NotedGuest(), g -> g.open + "/" + g.own + "/" + g.fixed);
    }
  }

  @UI("/file-records")
  public static class FileRecords extends AutoCrud<FileRecord> {
    @Override
    public CrudStore<FileRecord> store() {
      return storeOf(
          new FileRecord("1", "OPENVAL", "HUSH-own", "server"),
          g -> g.open() + "/" + g.own() + "/" + g.fixed());
    }
  }

  @UI("/noted-records")
  public static class NotedRecords extends AutoCrud<NotedRecord> {
    @Override
    public CrudStore<NotedRecord> store() {
      return storeOf(
          new NotedRecord("1", "OPENVAL", "HUSH-own", "server"),
          g -> g.open() + "/" + g.own() + "/" + g.fixed());
    }
  }

  @UI("/file-edit")
  public static class FileEdit extends AutoEditableView<FileGuest> {
    @Override
    public FileGuest load(HttpRequest httpRequest) {
      return new FileGuest();
    }

    @Override
    public void persist(FileGuest g, HttpRequest httpRequest) {
      SAVED.add(g.open + "/" + g.own + "/" + g.fixed);
    }
  }

  @UI("/noted-edit")
  public static class NotedEdit extends AutoEditableView<NotedGuest> {
    @Override
    public NotedGuest load(HttpRequest httpRequest) {
      return new NotedGuest();
    }

    @Override
    public void persist(NotedGuest g, HttpRequest httpRequest) {
      SAVED.add(g.open + "/" + g.own + "/" + g.fixed);
    }
  }

  @UI("/file-field")
  public static class FileField {
    public String name = "host";
    public FileGuest inner = new FileGuest();
  }

  @UI("/noted-field")
  public static class NotedField {
    public String name = "host";
    public NotedGuest inner = new NotedGuest();
  }

  @UI("/file-rows")
  public static class FileRows {
    public String name = "host";
    public List<FileGuest> rows = new ArrayList<>(List.of(new FileGuest()));
  }

  @UI("/noted-rows")
  public static class NotedRows {
    public String name = "host";
    public List<NotedGuest> rows = new ArrayList<>(List.of(new NotedGuest()));
  }

  @UISpec("specs/ui/file.yaml")
  public static class FileStep implements WizardStep {
    public String open = "OPENVAL";
    public String own = "HUSH-own";
    public String fixed = "server";
  }

  public static class NotedStep implements WizardStep {
    public String open = "OPENVAL";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "server";
  }

  public static class LastStep implements WizardStep {
    public String last = "x";
  }

  @UI("/file-wizard")
  public static class FileWizard extends Wizard {
    public FileStep one = new FileStep();
    public LastStep two = new LastStep();
  }

  @UI("/noted-wizard")
  public static class NotedWizard extends Wizard {
    public NotedStep one = new NotedStep();
    public LastStep two = new LastStep();
  }

  static final String FILE =
      """
      layout:
        type: VerticalLayout
        content:
          - {type: FormField, id: open, dataType: string}
          - {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}
          - {type: FormField, id: fixed, dataType: string, readOnlyUnless: {roles: [boss]}}
      """;

  /** Who saves at each address. */
  static final Map<String, Class<?>> WHO =
      Map.of(
          "/file-guests/1/edit", FileGuests.class,
          "/noted-guests/1/edit", NotedGuests.class,
          "/file-records/1/edit", FileRecords.class,
          "/noted-records/1/edit", NotedRecords.class,
          "/file-edit/edit", FileEdit.class,
          "/noted-edit/edit", NotedEdit.class);

  static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @TempDir Path dir;

  private <T> T with(java.util.function.Function<TestMateu, T> work) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    SpecsDir.write(dir, Map.of("file.yaml", FILE));
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu =
              TestMateu.withUis(
                  FileGuests.class,
                  NotedGuests.class,
                  FileRecords.class,
                  NotedRecords.class,
                  FileEdit.class,
                  NotedEdit.class,
                  FileField.class,
                  NotedField.class,
                  FileRows.class,
                  NotedRows.class,
                  FileWizard.class,
                  NotedWizard.class)) {
            return work.apply(mateu);
          }
        });
  }

  private static JsonNode ask(
      TestMateu mateu,
      String role,
      String route,
      String type,
      String action,
      Map<String, Object> state) {
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(
                route.indexOf('/', 1) > 0 ? route.substring(0, route.indexOf('/', 1)) : "_empty")
            .serverSideType(type)
            .actionId(action)
            .initiatorComponentId("x")
            .componentState(state)
            .parameters(Map.of())
            .build();
    return JSON.valueToTree(mateu.run(rq, TestIdentities.headersWithRoles(role)));
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> mapOf(JsonNode node) {
    return JSON.convertValue(node, Map.class);
  }

  private static JsonNode component(JsonNode answer) {
    var found = answer.findParents("serverSideType");
    return found.stream().filter(n -> n.path("initialData").has("open")).findFirst().orElse(null);
  }

  @Test
  void aRecordIsSavedWithoutWhatTheCallerMayNotChange() {
    for (var what : new String[] {"guests/1/edit", "records/1/edit", "edit/edit"}) {
      for (var by : new String[] {"/noted-", "/file-"}) {
        for (var role : new String[] {"staff", "boss"}) {
          var saved =
              with(
                  mateu -> {
                    var route = by + what;
                    var drawn = ask(mateu, role, route, "", "", Map.of());
                    // the crud or the editable view that saves, and the form it holds
                    var type = WHO.get(route).getName();
                    var held =
                        drawn.findParents("serverSideType").stream()
                            .filter(n -> type.equals(n.path("serverSideType").asText()))
                            .map(n -> mapOf(n.path("initialData")))
                            .findFirst()
                            .orElse(Map.of());
                    var form = component(drawn);
                    if (form == null) {
                      form = component(ask(mateu, role, route, type, "", held));
                    }
                    assertThat(form).as(route).isNotNull();
                    var state = new LinkedHashMap<String, Object>();
                    form.path("initialData")
                        .fields()
                        .forEachRemaining(
                            e ->
                                state.put(
                                    e.getKey(), JSON.convertValue(e.getValue(), Object.class)));
                    if ("staff".equals(role)) {
                      assertThat(state).as(route).doesNotContainKey("own");
                    }
                    state.put("open", "NEW");
                    state.put("own", "SENT");
                    state.put("fixed", "SENT");
                    SAVED.clear();
                    ask(mateu, role, route, type, "save", state);
                    return List.copyOf(SAVED);
                  });
          assertThat(saved)
              .as(by + what + " as " + role)
              .containsExactly("boss".equals(role) ? "NEW/SENT/SENT" : "NEW/HUSH-own/server");
        }
      }
    }
  }

  @Test
  void whatItHidesIsLeftOutInsideAnotherView() {
    for (var what : new String[] {"field", "rows", "wizard"}) {
      for (var by : new String[] {"/noted-", "/file-"}) {
        var route = by + what;
        String forStaff = with(m -> ask(m, "staff", route, "", "", Map.of()).toString());
        assertThat(forStaff).as(route).contains("OPENVAL").doesNotContain("HUSH");
        String forBoss = with(m -> ask(m, "boss", route, "", "", Map.of()).toString());
        assertThat(forBoss).as(route).contains("HUSH-own");
      }
    }
  }
}
