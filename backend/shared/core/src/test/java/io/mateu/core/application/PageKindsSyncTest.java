package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.infra.declarative.orchestrators.generaloverview.GeneralOverview;
import io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.LongTask;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import reactor.core.publisher.Flux;

/**
 * The Java half of {@code conformance/lists-in-tabs/page-kinds.json}: the parent of an embedded
 * list comes from the page's address for EVERY kind of page. The kinds are read off the framework's
 * own classes, so a new one fails here until it is covered; and nothing but {@code PageScope} may
 * bind a request to a page.
 */
class PageKindsSyncTest {

  static final ObjectMapper JSON = io.mateu.core.infra.WireMapper.shared();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/page-kinds.json");
  static final List<String> STORE = new ArrayList<>();

  public static class Row implements Identifiable {
    public String id = "r1";

    @Override
    public String id() {
      return id;
    }
  }

  abstract static class Store<T extends Identifiable> implements CrudStore<T> {
    @Override
    public String save(T entity) {
      return "7";
    }

    @Override
    public void deleteAllById(List<String> selectedIds) {}
  }

  public abstract static class ListOf extends AutoCrud<Row> {
    String parentId;

    @Override
    public CrudStore<Row> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Row> findById(String id) {
          STORE.add(parentId);
          return Optional.of(new Row());
        }

        @Override
        public List<Row> findAll() {
          STORE.add(parentId);
          return List.of(new Row());
        }

        @Override
        public String save(Row entity) {
          STORE.add(parentId);
          return "r1";
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {
          STORE.add(parentId);
        }
      };
    }
  }

  @UI("/kinds/rows")
  public static class Rows extends ListOf {}

  @UI("/kinds/built-rows")
  public static class BuiltRows extends ListOf {}

  public static class OwnRows extends ListOf {}

  /** A list with no route of its own: it answers on {@code _subresource/<page>/<field>}. */
  public static class Homeless extends ListOf {}

  private static BuiltRows rowsOf(String parentId) {
    var rows = new BuiltRows();
    rows.parentId = parentId;
    return rows;
  }

  public static class Plain {
    @ReadOnly public String parentId;

    @Subresource(context = "parentId")
    public Rows list;
  }

  private static Component embedded(String parentId) {
    var plain = new Plain();
    plain.parentId = parentId;
    return new EmbeddedView(plain);
  }

  private static Dialog dialog(String parentId) {
    return Dialog.builder().headerTitle("d").content(embedded(parentId)).build();
  }

  private static Component around(Component content) {
    return VerticalLayout.builder().content(List.of(content)).build();
  }

  public static class Section {
    @ReadOnly public String parentId = "A";

    @Subresource(context = "parentId")
    public Rows list;
  }

  public static class SectionPage {
    public String title = "section";
    public Section section = new Section();
  }

  public static class ParentStep implements WizardStep {
    @ReadOnly public String parentId;

    @Subresource(context = "parentId")
    public Rows list;
  }

  public static class NoteStep implements WizardStep {
    @ReadOnly public String parentId;

    public String note = "";
  }

  public static class DoneStep implements WizardStep {
    public String outcome = "ok";
  }

  public static class WizardPage extends Wizard {
    ParentStep one = new ParentStep();
    NoteStep two = new NoteStep();
    DoneStep done;

    @WizardCompletionAction
    Object finish() {
      return null;
    }
  }

  public static class LaterStep extends Wizard {
    NoteStep one = new NoteStep();
    ParentStep two = new ParentStep();
    DoneStep done;

    @WizardCompletionAction
    Object finish() {
      return null;
    }
  }

  public static class MasterDetail extends MasterDetailView {
    @ReadOnly public String parentId;

    @Subresource(context = "parentId")
    public Rows list;

    @Override
    protected void load(HttpRequest httpRequest) {}
  }

  @UI("/kinds/master-detail-home")
  public static class MasterDetailHome extends MasterDetailView {
    @ReadOnly public String parentId = "A";

    @Subresource(context = "parentId")
    public Rows list;

    @Override
    protected void load(HttpRequest httpRequest) {}
  }

  @UI("/kinds/editable-view")
  public static class Editable extends EditableView<Plain, Plain> {
    @ReadOnly public String parentId = "A";

    @Override
    public Plain view(HttpRequest httpRequest) {
      var plain = new Plain();
      plain.parentId = parentId;
      return plain;
    }

    @Override
    public Plain editor(HttpRequest httpRequest) {
      return view(httpRequest);
    }

    @Override
    public void save(HttpRequest httpRequest) {}
  }

  public static class OverviewPage extends GeneralOverview<Row> {
    @ReadOnly public String parentId;

    @Override
    protected List<Option> switcherOptions(HttpRequest httpRequest) {
      return List.of(new Option("1", "one"));
    }

    @Override
    protected Row load(String id, HttpRequest httpRequest) {
      return new Row();
    }

    @Override
    protected Component overview(Row row, HttpRequest httpRequest) {
      return embedded(parentId);
    }

    @Override
    protected Component emptyOverview() {
      return embedded(parentId);
    }
  }

  public static class Collection extends CollectionDetail<Row> {
    @ReadOnly public String parentId;

    @Override
    protected List<Row> rows(String searchText, HttpRequest httpRequest) {
      return List.of(new Row());
    }

    @Override
    protected String idOf(Row row) {
      return row.id;
    }

    @Override
    protected String titleOf(Row row) {
      return row.id;
    }

    @Override
    protected Component detail(Row row, HttpRequest httpRequest) {
      return embedded(parentId);
    }

    @Override
    protected Component emptyDetail() {
      return embedded(parentId);
    }
  }

  public static class Tree implements ComponentTreeSupplier {
    public String parentId;

    @Override
    public Component component(HttpRequest httpRequest) {
      return around(embedded(parentId));
    }
  }

  public static class TreeList implements ComponentTreeSupplier {
    public String parentId;

    @Override
    public Component component(HttpRequest httpRequest) {
      return around(new EmbeddedView(rowsOf(parentId)));
    }
  }

  public static class Rec implements Identifiable {
    public String id = "1";
    public String parentId = "A";

    @Subresource(context = "parentId")
    public Rows list;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/kinds/records")
  public static class Records extends AutoCrud<Rec> {
    @ViewToolbarButton
    public Object touch(Rec record) {
      return record;
    }

    @Override
    public CrudStore<Rec> store() {
      return new Store<>() {
        @Override
        public Optional<Rec> findById(String id) {
          return Optional.of(new Rec());
        }

        @Override
        public List<Rec> findAll() {
          return List.of();
        }
      };
    }
  }

  public static class RenamedPath implements PostHydrationHandler {
    public String ref;
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = rowsOf(ref);
    }
  }

  public static class SectionPath implements PostHydrationHandler {
    public String parentId;
    public Plain section;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      section = new Plain();
      section.parentId = parentId;
    }
  }

  public static class Renamed implements PostHydrationHandler {
    @ReadOnly public String ref;
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      if (ref == null) {
        ref = "A";
      }
      list = rowsOf(ref);
    }
  }

  public static class RenamedTree implements ComponentTreeSupplier, PostHydrationHandler {
    @ReadOnly public String ref;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      if (ref == null) {
        ref = "A";
      }
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return around(new EmbeddedView(rowsOf(ref)));
    }
  }

  public static class RenamedAction implements PostHydrationHandler {
    @ReadOnly public String ref;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      if (ref == null) {
        ref = "A";
      }
    }

    @Button
    public Object open() {
      return dialog(ref);
    }
  }

  public static class Converted {
    public Integer num;

    @Button
    public Object open() {
      return dialog(String.valueOf(num));
    }
  }

  public static class Opening {
    public String parentId;

    @Button
    public Object drawer() {
      return Drawer.builder().headerTitle("d").content(embedded(parentId)).build();
    }

    @Button
    public Object dialog() {
      return PageKindsSyncTest.dialog(parentId);
    }
  }

  public static class Streaming {
    public String parentId;

    @Button
    public Flux<?> run() {
      return LongTask.create("t").run(progress -> Flux.defer(() -> Flux.just(dialog(parentId))));
    }
  }

  public static class Child implements Identifiable {
    public String id;
    public String parentId;
    public String moveTo;

    @Override
    public String id() {
      return id;
    }
  }

  static final List<String> SAVED = new ArrayList<>();

  @UI("/kinds/children")
  public static class Children extends AutoCrud<Child> {
    String parentId;

    @Override
    public CrudStore<Child> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Child> findById(String id) {
          var child = new Child();
          child.id = id;
          child.parentId = "A";
          return "c1".equals(id) ? Optional.of(child) : Optional.empty();
        }

        @Override
        public List<Child> findAll() {
          return List.of();
        }

        @Override
        public String save(Child entity) {
          SAVED.add(parentId + "/" + entity.parentId + "/" + entity.moveTo);
          return "c1";
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  public static class Family {
    @ReadOnly public String parentId;

    @Subresource(context = "parentId")
    public Children list;
  }

  // ── what the state may do to a field the user cannot edit ──────────────────

  public static class Emptied implements PostHydrationHandler {
    @ReadOnly public String ref = "A";
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = rowsOf(ref);
    }
  }

  public static class SwitchedOff implements PostHydrationHandler {
    @ReadOnly public boolean locked = true;
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = rowsOf(locked ? "A" : "B");
    }
  }

  public static class AskedOff implements PostHydrationHandler {
    @ReadOnly public boolean locked;
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = rowsOf(locked ? "B" : "A");
    }
  }

  public static class Inside {
    @ReadOnly public String ref = "A";
  }

  public static class Around {
    public Inside inner = new Inside();
  }

  public static class AskedInside implements PostHydrationHandler {
    public Around outer = new Around();
    public BuiltRows list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = rowsOf(outer.inner.ref);
    }
  }

  @UI("/states/asked-loaded")
  public static class AskedLoaded extends MasterDetailView {
    @ReadOnly public String ref;
    public BuiltRows list;

    @Override
    protected void load(HttpRequest httpRequest) {
      if (ref == null) {
        ref = "A";
      }
      list = rowsOf(ref);
    }
  }

  public static class AskedComposed implements ComponentTreeSupplier {
    @ReadOnly public String ref;

    @Override
    public Component component(HttpRequest httpRequest) {
      if (ref == null) {
        ref = "A";
      }
      return around(new EmbeddedView(rowsOf(ref)));
    }
  }

  public static class Told {
    @ReadOnly public String ref;
    public String note = "";
  }

  public static class Flattened {
    public Told section = new Told();

    @Button
    public Object fill() {
      section.ref = "A";
      return this;
    }

    @Button
    public Object open() {
      return dialog(section.ref);
    }
  }

  public static class Derived {
    @ReadOnly public String ref;
    @ReadOnly public String other;

    @Button
    public Object derive() {
      other = ref;
      return this;
    }

    @Button
    public Object open() {
      return dialog(other);
    }
  }

  static final java.util.concurrent.atomic.AtomicInteger CLOCK =
      new java.util.concurrent.atomic.AtomicInteger();

  public static class Changing implements PostHydrationHandler {
    public String parentId;
    @ReadOnly public String updated;
    @ReadOnly public double amount;
    @ReadOnly public java.time.LocalDateTime at;
    @ReadOnly public List<Told> lines;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      updated = String.valueOf(CLOCK.incrementAndGet());
      amount = CLOCK.get() + 0.50;
      at = java.time.LocalDateTime.of(2026, 1, 1, 0, 0).plusHours(CLOCK.get());
      var line = new Told();
      line.ref = updated;
      lines = List.of(line);
    }

    @Button
    public Object open() {
      return dialog(parentId);
    }
  }

  public static class Opened {
    @ReadOnly public String ref;

    @Button
    public Object open() {
      return dialog(ref);
    }
  }

  public static class Opener {
    @Button
    public Object open() {
      var opened = new Opened();
      opened.ref = "A";
      return Dialog.builder().headerTitle("d").content(new EmbeddedView(opened)).build();
    }
  }

  public static class Unsaved implements Identifiable {
    public String id;

    @Subresource(context = "parentId=id")
    public Rows list;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/states/unsaved")
  public static class NewRecord extends AutoCrud<Unsaved> {
    @Override
    public CrudStore<Unsaved> store() {
      return new Store<>() {
        @Override
        public Optional<Unsaved> findById(String id) {
          return Optional.empty();
        }

        @Override
        public List<Unsaved> findAll() {
          return List.of();
        }
      };
    }
  }

  public static class UnsavedToo implements Identifiable {
    public String id;

    @Subresource(context = "parentId=id")
    public Homeless list;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/states/unsaved-too")
  public static class NewRecordToo extends AutoCrud<UnsavedToo> {
    @Override
    public CrudStore<UnsavedToo> store() {
      return new Store<>() {
        @Override
        public Optional<UnsavedToo> findById(String id) {
          return Optional.empty();
        }

        @Override
        public List<UnsavedToo> findAll() {
          return List.of();
        }
      };
    }
  }

  /** kind → its page, the action asked for, the list drawn. */
  record Kind(Class<?> page, String action, Class<?> list) {}

  static final Map<String, Kind> KINDS = new LinkedHashMap<>();
  static final Map<String, Class<?>> STATES = new LinkedHashMap<>();

  static {
    KINDS.put("plain", new Kind(Plain.class, "", Rows.class));
    KINDS.put("section", new Kind(SectionPage.class, "", Rows.class));
    KINDS.put("wizard", new Kind(WizardPage.class, "", Rows.class));
    KINDS.put("wizard-next", new Kind(LaterStep.class, "next", Rows.class));
    KINDS.put("master-detail", new Kind(MasterDetail.class, "", Rows.class));
    KINDS.put("master-detail-home", new Kind(MasterDetailHome.class, "", Rows.class));
    KINDS.put("editable-view", new Kind(Editable.class, "", Rows.class));
    KINDS.put("overview", new Kind(OverviewPage.class, "", Rows.class));
    KINDS.put("collection-detail", new Kind(Collection.class, "", Rows.class));
    KINDS.put("tree", new Kind(Tree.class, "", Rows.class));
    KINDS.put("tree-list", new Kind(TreeList.class, "", BuiltRows.class));
    KINDS.put("record", new Kind(Records.class, "", Rows.class));
    KINDS.put("record-action", new Kind(Records.class, "action-on-view-touch", Rows.class));
    KINDS.put("own-list", new Kind(OwnRows.class, "search", OwnRows.class));
    KINDS.put("renamed-path", new Kind(RenamedPath.class, "", BuiltRows.class));
    KINDS.put("section-path", new Kind(SectionPath.class, "", Rows.class));
    KINDS.put("renamed", new Kind(Renamed.class, "", BuiltRows.class));
    KINDS.put("renamed-tree", new Kind(RenamedTree.class, "", BuiltRows.class));
    KINDS.put("renamed-action", new Kind(RenamedAction.class, "open", Rows.class));
    KINDS.put("converted", new Kind(Converted.class, "open", Rows.class));
    KINDS.put("streamed", new Kind(Streaming.class, "run", Rows.class));
    KINDS.put("drawer", new Kind(Opening.class, "drawer", Rows.class));
    KINDS.put("dialog", new Kind(Opening.class, "dialog", Rows.class));
    STATES.put("emptied", Emptied.class);
    STATES.put("emptied-path", Opening.class);
    STATES.put("flattened", Flattened.class);
    STATES.put("switched-off", SwitchedOff.class);
    STATES.put("asked-off", AskedOff.class);
    STATES.put("asked-inside", AskedInside.class);
    STATES.put("asked-loaded", AskedLoaded.class);
    STATES.put("asked-composed", AskedComposed.class);
    STATES.put("derived", Derived.class);
    STATES.put("changing", Changing.class);
    STATES.put("opened", Opener.class);
    STATES.put("new-record", NewRecord.class);
  }

  /** The framework's base classes of a page, each walked by a kind of its own or its base's. */
  static final List<String> COVERED =
      List.of(
          "CalendarPage",
          "SmartSearchPage",
          "ItemOverview",
          "Wizard",
          "MasterDetailView",
          "Dashboard",
          "DataManagement",
          "Foldout",
          "Welcome",
          "AutoCrud",
          "TodoList",
          "FilteredAutoCrud",
          "Crud",
          "GeneralOverview",
          "AutoEditableView",
          "CollectionDetail",
          "EditableView",
          "HeroSearch",
          "GanttPage",
          "ImportWizard",
          "MultiView");

  /** The kinds whose address names another field than {@code parentId}. */
  static final Map<String, String> PARAMETER =
      Map.of(
          "renamed-path", "ref",
          "renamed", "other",
          "renamed-tree", "other",
          "renamed-action", "other",
          "converted", "num");

  private static String homeOf(Class<?> page) {
    return page.isAnnotationPresent(UI.class) ? page.getAnnotation(UI.class).value() : null;
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      var out = new ArrayList<RouteEntry>();
      KINDS.forEach(
          (kind, of) -> {
            if (homeOf(of.page()) == null) {
              out.add(
                  RouteEntry.of(
                      "kinds/" + kind + "/:" + PARAMETER.getOrDefault(kind, "parentId"),
                      of.page().getName()));
            }
          });
      for (var page :
          List.of(
              Emptied.class,
              Flattened.class,
              SwitchedOff.class,
              AskedOff.class,
              AskedComposed.class,
              AskedInside.class,
              Derived.class,
              Changing.class,
              Opener.class,
              Opened.class)) {
        out.add(
            RouteEntry.of(
                page == Changing.class
                    ? "states/Changing/:parentId"
                    : "states/" + page.getSimpleName(),
                page.getName()));
      }
      out.add(RouteEntry.of("kinds/family/:parentId", Family.class.getName()));
      return out;
    }
  }

  static TestMateu mateu;
  static JsonNode spec;

  @BeforeAll
  static void boot() throws IOException {
    spec = JSON.readTree(SPEC.toFile());
    mateu =
        TestMateu.withUisAndBeans(
            List.of(new Routes()),
            Rows.class,
            Children.class,
            BuiltRows.class,
            MasterDetailHome.class,
            Editable.class,
            Records.class,
            NewRecord.class,
            AskedLoaded.class,
            NewRecordToo.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void clear() {
    STORE.clear();
  }

  static Stream<Arguments> cases() {
    return KINDS.keySet().stream()
        .flatMap(kind -> Stream.of(Arguments.of(kind, false), Arguments.of(kind, true)));
  }

  static final String FORGED =
      """
      {"parentId":"B","section":{"parentId":"B"},"id":"1","ref":"B","num":"07"}
      """;

  @ParameterizedTest(name = "{0} forged={1}")
  @MethodSource("cases")
  void theListOfEveryKindOfPageAnswersForTheAddress(String kind, boolean forged)
      throws IOException {
    var of = KINDS.get(kind);
    var says = "converted".equals(kind) ? "1" : "A"; // what the address names: a number there
    var home = homeOf(of.page());
    var route =
        of.page() == Records.class
            ? "/kinds/records/1"
            : home != null ? home : "/kinds/" + kind + "/" + says;
    var state = (ObjectNode) JSON.readTree(forged ? FORGED : "{}");
    if (of.page() == Records.class && !of.action().isEmpty()) {
      state.put("_componentRoute", home).put("id", "1");
    }
    // an orchestrator answers a load with its shell, whose own load asks for the page inside
    var inside =
        io.mateu.core.infra.declarative.orchestrators.MultiView.class.isAssignableFrom(of.page())
            && of.page() != Records.class;
    if (inside) {
      state.put("_componentRoute", route);
    }
    var refusable = forged && spec.path("kinds").path(kind).has("forbidden");
    var answer =
        "streamed".equals(kind)
            ? streamed(route, of.page(), of.action(), state)
            : send(route, home != null ? home : route, of.page().getName(), of.action(), state);
    if ("own-list".equals(kind)) {
      assertThat(STORE).isNotEmpty().containsOnly("A");
      return;
    }
    if (refusable) {
      refused(answer, of.list());
      return;
    }
    assertThat(asked(answer, of.list())).isEqualTo(says);
    // and when nobody has said yet what the type is: a fresh link
    if (of.action().isEmpty() && of.page() != Records.class && !inside) {
      assertThat(asked(send(route, "_empty", null, "", state), of.list())).isEqualTo(says);
    }
  }

  private static JsonNode page(Class<?> type, String action, ObjectNode state) {
    var route =
        type == Changing.class
            ? "/states/Changing/A"
            : type == Opening.class ? "/kinds/dialog/A" : "/states/" + type.getSimpleName();
    return send(route, route, type.getName(), action, state);
  }

  private static ObjectNode json(String text) {
    try {
      return (ObjectNode) JSON.readTree(text);
    } catch (IOException e) {
      throw new IllegalArgumentException(e);
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"\"\"", "null", "0", "false"})
  void whatThePageOrItsAddressSaysIsNotEmptied(String empty) {
    assertThat(asked(page(Emptied.class, "", json("{}")), BuiltRows.class)).isEqualTo("A");
    answersForAOrIsRefused(
        page(Emptied.class, "", json("{\"ref\":" + empty + "}")), BuiltRows.class);
    answersForAOrIsRefused(
        page(Opening.class, "dialog", json("{\"parentId\":" + empty + "}")), Rows.class);
  }

  private static void answersForAOrIsRefused(JsonNode answer, Class<?> rows) {
    STORE.clear();
    try {
      assertThat(asked(answer, rows)).isEqualTo("A");
    } catch (RuntimeException refused) {
      assertThat(MateuForbiddenException.find(refused)).isNotNull();
      assertThat(STORE).isEmpty();
    }
  }

  @Test
  void aFieldTheUserCannotEditIsNotSwitchedOff() {
    assertThat(asked(page(SwitchedOff.class, "", json("{}")), BuiltRows.class)).isEqualTo("A");
    refused(page(SwitchedOff.class, "", json("{\"locked\":false}")), BuiltRows.class);
  }

  @Test
  void theQueryStringDoesNotSwitchOnWhatThePageSaysIsOff() {
    var route = "/states/AskedOff";
    var answer =
        JSON.valueToTree(
            mateu.runWithQuery(
                request(route, route, AskedOff.class.getName(), "", json("{}")),
                Map.of("locked", "true")));
    assertThat(asked(answer, BuiltRows.class)).isEqualTo("A");
  }

  @Test
  void theQueryStringSaysNothingOfAFieldInsideASection() {
    var route = "/states/AskedInside";
    for (var query : List.of(Map.of("outer-inner-ref", "B"), Map.of("outer.inner.ref", "B"))) {
      var answer =
          JSON.valueToTree(
              mateu.runWithQuery(
                  request(route, route, AskedInside.class.getName(), "", json("{}")), query));
      assertThat(asked((JsonNode) answer, BuiltRows.class)).isEqualTo("A");
    }
  }

  @Test
  void theQueryStringDoesNotWinOverWhatThePageFillsLater() {
    for (var page : List.of(AskedLoaded.class, AskedComposed.class)) {
      var home = homeOf(page);
      var route = home != null ? home : "/states/" + page.getSimpleName();
      var state = home != null ? json("{}").put("_componentRoute", home) : json("{}");
      var answer =
          JSON.valueToTree(
              mateu.runWithQuery(
                  request(route, route, page.getName(), "", state), Map.of("ref", "B")));
      assertThat(asked((JsonNode) answer, BuiltRows.class)).as(page.getSimpleName()).isEqualTo("A");
    }
  }

  /** The same page, when it is the state that says it: refused, with or without the link's word. */
  @Test
  void aStateThatSaysWhatThePageLoadsIsRefused() {
    var home = homeOf(AskedLoaded.class);
    for (var query : List.of(Map.<String, String>of(), Map.of("ref", "B"))) {
      var state = json("{}").put("_componentRoute", home).put("ref", "B");
      org.assertj.core.api.Assertions.assertThatThrownBy(
              () ->
                  mateu.runWithQuery(
                      request(home, home, AskedLoaded.class.getName(), "", state), query))
          .isInstanceOf(io.mateu.core.application.security.MateuForbiddenException.class);
    }
  }

  @Test
  void whatADoubtfulPageDerivesIsNotSealed() {
    var state = sentBack(page(Derived.class, "derive", json("{\"ref\":\"B\"}")), Derived.class);
    assertThat(state.path("other").asText()).isEqualTo("B");
    state.remove("ref");
    refused(page(Derived.class, "open", state), Rows.class);
  }

  @Test
  void aFlattenedKeyIsCheckedAsTheBinderReadsIt() {
    var state = sentBack(page(Flattened.class, "fill", json("{}")), Flattened.class);
    assertThat(asked(page(Flattened.class, "open", state), Rows.class)).isEqualTo("A");
    var forged = state.deepCopy();
    forged.set("section", json("{\"ref\":\"A\"}"));
    refused(page(Flattened.class, "open", forged.put("section-ref", "B")), Rows.class);
  }

  @Test
  void aFieldThatChangesOnEveryRequestKeepsTheList() {
    var state = sentBack(page(Changing.class, "", json("{}")), Changing.class);
    assertThat(asked(page(Changing.class, "open", state), Rows.class)).isEqualTo("A");
    refused(page(Changing.class, "open", state.deepCopy().put("updated", "-1")), Rows.class);
    refused(page(Changing.class, "open", state.deepCopy().put("amount", 99999)), Rows.class);
    var forged = state.deepCopy();
    ((ObjectNode) forged.path("lines").path(0)).put("ref", "-1");
    refused(page(Changing.class, "open", forged), Rows.class);
  }

  @Test
  void aPageAnActionOpenedKeepsWhatItWasGiven() {
    var state = sentBack(page(Opener.class, "open", json("{}")), Opened.class);
    assertThat(asked(page(Opened.class, "open", state), Rows.class)).isEqualTo("A");
    refused(page(Opened.class, "open", state.deepCopy().put("ref", "B")), Rows.class);
  }

  /** The server says so — it drew a creation form —, never the request. */
  @ParameterizedTest
  @ValueSource(strings = {"{}", "{\"id\":\"B\",\"parentId\":\"B\"}"})
  void theListOfARecordNotStoredYetIsEmpty(String claimed) {
    for (var crud : List.of(NewRecord.class, NewRecordToo.class)) {
      var rows = crud == NewRecord.class ? Rows.class : Homeless.class;
      var home = homeOf(crud);
      var answer = send(home + "/new", home, crud.getName(), "", json(claimed));
      var island = islandOf(answer, rows);
      var parts = island.path("route").asText().split("\\?", 2);
      for (var markers : List.of(true, false)) {
        for (var asked :
            List.of(
                List.of("search", ""),
                List.of("new", ""),
                List.of("create", ""),
                List.of("save", ""),
                List.of("", "/r1"),
                List.of("", "/r1/edit"),
                List.of("save", "/r1"))) {
          var state = json("{}");
          if (markers) {
            state.setAll((ObjectNode) island.path("initialData"));
          } else {
            state.set("_seal", island.path("initialData").path("_seal"));
          }
          state.setAll(json(claimed));
          var got =
              send(
                  parts[0] + asked.get(1) + (markers ? "?" + parts[1] : ""),
                  parts[0],
                  rows.getName(),
                  asked.get(0),
                  state);
          // it is the seal that says so, not the markers beside it
          assertThat(ListsInTabsJourneyTest.Tab.all(got, "id", "r1")).as("%s", asked).isEmpty();
          if (asked.get(0).equals("search")) {
            assertThat(
                    got.path("fragments")
                        .path(0)
                        .path("data")
                        .path("crud")
                        .path("page")
                        .path("content"))
                .isEmpty();
          } else if (asked.get(0).equals("new")) {
            assertThat(got.path("messages").path(0).path("text").asText())
                .isEqualTo("Save the record first");
          }
        }
      }
      var drawn =
          send(
              island.path("route").asText(),
              parts[0],
              rows.getName(),
              "",
              (ObjectNode) island.path("initialData"));
      assertThat(drawn.path("fragments")).isNotEmpty();
      assertThat(STORE).isEmpty();
    }
  }

  /** On a page of its own a list has no parent: its query string cannot give it one. */
  @Test
  void theQueryStringGivesAListNoParent() {
    for (var action : List.of("", "search")) {
      mateu.runWithQuery(
          request("/kinds/rows", "/kinds/rows", Rows.class.getName(), action, json("{}")),
          Map.of("parentId", "B"));
    }
    assertThat(STORE).isNotEmpty().containsOnlyNulls();
  }

  /** A child belongs to the parent of the page it is edited in, whatever its form says. */
  @Test
  void aChildIsSavedUnderThePagesParent() {
    var page = send("/kinds/family/A", "_empty", Family.class.getName(), "", json("{}"));
    var island = islandOf(page, Children.class);
    for (var inner : List.of("/new", "/c1/edit")) {
      SAVED.clear();
      var state = (ObjectNode) island.path("initialData").deepCopy();
      state.put("_islandRoute", inner).put("_route", inner).put("parentId", "B").put("moveTo", "B");
      if (inner.startsWith("/c1")) {
        state.put("id", "c1");
      }
      var parts = island.path("route").asText().split("\\?", 2);
      send(
          parts[0] + inner + "?" + parts[1],
          parts[0],
          Children.class.getName(),
          inner.equals("/new") ? "create" : "save",
          state);
      assertThat(SAVED).as(inner).containsExactly("A/A/B");
    }
  }

  @Test
  void everyKindOfPageTheFrameworkHasIsCovered() throws IOException {
    assertThat(names(spec.path("kinds"))).containsExactlyInAnyOrderElementsOf(KINDS.keySet());
    assertThat(names(spec.path("states"))).containsExactlyInAnyOrderElementsOf(STATES.keySet());
    var pages = new ArrayList<String>();
    try (var files =
        java.nio.file.Files.walk(Path.of("src/main/java/io/mateu/core/infra/declarative"))) {
      for (var file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
        var name = file.getFileName().toString().replace(".java", "");
        if (java.nio.file.Files.readString(file).contains("public abstract class " + name)) {
          pages.add(name);
        }
      }
    }
    // a new kind of page: add it to COVERED and, with a page of its own, to page-kinds.json
    assertThat(pages).isNotEmpty().allSatisfy(name -> assertThat(COVERED).contains(name));
  }

  private static List<String> names(JsonNode node) {
    var out = new ArrayList<String>();
    node.fieldNames().forEachRemaining(out::add);
    return out;
  }

  @Test
  void onlyTheBinderBinds() throws IOException {
    // a page is made of a request by InstanceFactory.createInstance and ReflectionInstanceFactory
    // .part, which go through PageScope; newInstance with the request's state skips it
    try (var files = java.nio.file.Files.walk(Path.of("src/main/java/io/mateu/core"))) {
      for (var file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
        assertThat(java.nio.file.Files.readString(file).replaceAll("\\s+", ""))
            .as("%s", file)
            .doesNotContainPattern("[.]newInstance\\([^;]*?componentState\\(\\),httpRequest\\)");
      }
    }
  }

  @Test
  void aPageFilledAnyOtherWayGivesItsListNoSeal() {
    var request = new io.mateu.core.testutil.FakeHttpRequest(RunActionRqDto.builder().build());
    io.mateu.core.infra.security.PageScope.begin(request);
    var page = new Plain();
    page.parentId = "B";
    // a kind of page that takes the request's state by itself fails CLOSED
    assertThat(io.mateu.core.infra.security.PageScope.vouched(page, request)).isFalse();
  }

  private static JsonNode islandOf(JsonNode answer, Class<?> rows) {
    return ListsInTabsJourneyTest.Tab.all(answer, "serverSideType", rows.getName()).stream()
        .filter(n -> n.path("initialData").size() > 0)
        .findFirst()
        .orElseThrow(() -> new AssertionError("no list in " + answer));
  }

  /** What the list's store is asked for when it searches with what the page gave it. */
  private static String asked(JsonNode answer, Class<?> rows) {
    var island = islandOf(answer, rows);
    STORE.clear();
    var route = island.path("route").asText();
    send(
        route,
        route.split("\\?")[0],
        rows.getName(),
        "search",
        (ObjectNode) island.path("initialData"));
    return STORE.get(STORE.size() - 1);
  }

  private static void refused(JsonNode answer, Class<?> rows) {
    var island = islandOf(answer, rows);
    assertThat(island).isNotNull();
    STORE.clear();
    assertThat(ListsInTabsJourneyTest.refused(() -> asked(answer, rows))).isTrue();
    assertThat(STORE).isEmpty();
  }

  /** The state a browser holds after {@code answer}: what the page was answered with. */
  private static ObjectNode sentBack(JsonNode answer, Class<?> type) {
    var state = JSON.createObjectNode();
    for (var node : ListsInTabsJourneyTest.Tab.all(answer, "serverSideType", type.getName())) {
      if (node.path("initialData") instanceof ObjectNode initial) {
        state.setAll(initial);
      }
    }
    for (var fragment : answer.path("fragments")) {
      if (fragment.path("state") instanceof ObjectNode sent) {
        state.setAll(sent);
      }
    }
    assertThat(state.size()).as("state of %s in %s", type, answer).isPositive();
    return state;
  }

  @SuppressWarnings("unchecked")
  private static RunActionRqDto request(
      String route, String consumed, String type, String action, ObjectNode state) {
    return RunActionRqDto.builder()
        .route(route)
        .consumedRoute(consumed)
        .serverSideType(type)
        .actionId(action)
        .initiatorComponentId("t")
        .componentState(JSON.convertValue(state, Map.class))
        .parameters(Map.of())
        .build();
  }

  private static JsonNode send(
      String route, String consumed, String type, String action, ObjectNode state) {
    return JSON.valueToTree(mateu.run(request(route, consumed, type, action, state)));
  }

  /** What the SSE endpoint streams: the rest of the task is drawn once the request is over. */
  private static JsonNode streamed(String route, Class<?> type, String action, ObjectNode state) {
    return JSON.valueToTree(
        Map.of("fragments", mateu.runAll(request(route, route, type.getName(), action, state))));
  }
}
