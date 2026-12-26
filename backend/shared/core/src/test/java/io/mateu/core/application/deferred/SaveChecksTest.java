package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.WizardCompletionAction;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.CrudDisplay;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.Toggle;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * What the check of a save does when the form cannot be drawn, and to a form with nothing that
 * loads: only a form known to have such a load is ever kept from saving.
 */
class SaveChecksTest {

  static final List<String> SAVED = new ArrayList<>();
  static boolean broken;
  static boolean refusing;
  static final java.util.concurrent.atomic.AtomicInteger READ =
      new java.util.concurrent.atomic.AtomicInteger();

  /** A role locks one of its fields, so a source could fill it for some and not for others. */
  public static class Plain implements Identifiable {
    public String id;

    @ReadOnlyUnless(roles = "editor")
    public String name = "stored";

    public String notes = "stored notes";

    @Override
    public String id() {
      return id;
    }

    /** Drawn as the form's title. */
    @Override
    public String toString() {
      if (broken) {
        throw new IllegalStateException("cannot be drawn");
      }
      return "form";
    }
  }

  public static class Loading extends Plain {
    @HiddenInList
    @Load(
        url = "/filled",
        proxy = true,
        into = {"name", "notes"})
    Component person = Card.builder().id("person").content(new Text("person")).build();
  }

  /** One key of its own, and something made in code beside it. */
  public static class LoadingOne extends Plain {
    @HiddenInList
    @Load(url = "/filled", proxy = true, into = "notes")
    Component person = Card.builder().id("person").content(new Text("person")).build();

    @HiddenInList
    private java.util.concurrent.Callable<Component> more = () -> new Text("made in code");
  }

  @UI("/loading-one")
  public static class LoadingOneCrud extends AutoCrud<LoadingOne> {
    @Override
    public CrudStore<LoadingOne> store() {
      return stored(LoadingOne::new);
    }
  }

  /** Nothing in it loads, and nobody can tell without drawing it. */
  @UI("/in-code")
  public static class InCodePage implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    public String notes = "stored notes";

    @Override
    public Component component(HttpRequest httpRequest) {
      if (refusing) {
        refusing = false; // the app's own drawings, before and after the save, go well
        throw new io.mateu.uidl.UserFacingException("Not on Sundays");
      }
      return new Text("made in code");
    }

    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(notes);
    }
  }

  private static <T extends Plain> CrudStore<T> stored(Supplier<T> made) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        var one = made.get();
        one.id = id;
        return Optional.of(one);
      }

      @Override
      public String save(T one) {
        SAVED.add(one.notes);
        return one.id == null ? "G-2" : one.id;
      }

      @Override
      public List<T> findAll() {
        return List.of(findById("G-1").get(), findById("G-2").get());
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/plain")
  public static class PlainCrud extends AutoCrud<Plain> {
    @Override
    public CrudStore<Plain> store() {
      return stored(Plain::new);
    }
  }

  @UI("/plain-drawer")
  public static class PlainDrawer extends PlainCrud {
    @Override
    public CrudDisplay display() {
      return CrudDisplay.defaults().toBuilder().saveAndNext(Toggle.on).build();
    }

    @Override
    public boolean editInDrawer() {
      return true;
    }
  }

  @UI("/loading")
  public static class LoadingCrud extends AutoCrud<Loading> {
    @Override
    public CrudStore<Loading> store() {
      return stored(Loading::new);
    }
  }

  @UI("/loading-drawer")
  public static class LoadingDrawer extends LoadingCrud {
    @Override
    public CrudDisplay display() {
      return CrudDisplay.defaults().toBuilder().saveAndNext(Toggle.on).build();
    }

    @Override
    public boolean editInDrawer() {
      return true;
    }
  }

  @UI("/plain-view")
  public static class PlainView extends AutoEditableView<Plain> {
    @Override
    public Plain load(HttpRequest httpRequest) {
      READ.incrementAndGet();
      return stored(Plain::new).findById("G-1").get();
    }

    @Override
    public void persist(Plain one, HttpRequest httpRequest) {
      SAVED.add(one.notes);
    }
  }

  public static class PlainStep implements WizardStep {
    @ReadOnlyUnless(roles = "editor")
    public String name = "stored";

    public String notes = "stored notes";
  }

  public static class LoadingStep extends PlainStep {
    @Load(
        url = "/filled",
        proxy = true,
        into = {"name", "notes"})
    Component person = Card.builder().id("person").content(new Text("person")).build();
  }

  public static class LastStep implements WizardStep {
    public String said;
  }

  @UI("/plain-wizard")
  public static class PlainWizard extends Wizard {
    public PlainStep first;
    public PlainStep last;

    @WizardCompletionAction
    @Button
    public void finish() {
      SAVED.add("finished");
    }
  }

  @UI("/loading-wizard")
  public static class LoadingWizard extends Wizard {
    public LoadingStep first;
    public LoadingStep last;

    @WizardCompletionAction
    @Button
    public void finish() {
      SAVED.add("finished");
    }
  }

  @UI("/plain-page")
  public static class PlainPage extends Plain {
    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(notes);
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  static final String UNCHECKED =
      "This couldn't be saved: a part of the form couldn't be checked. Try again.";
  private static final String REFUSAL =
      "person isn't available to you, so this can't be saved. Cancel to leave without saving.";
  private TestMateu mateu;

  @BeforeEach
  void boot() {
    SAVED.clear();
    broken = false;
    refusing = false;
    READ.set(0);
    mateu =
        TestMateu.withUis(
                PlainCrud.class,
                PlainDrawer.class,
                LoadingCrud.class,
                LoadingDrawer.class,
                LoadingOneCrud.class,
                InCodePage.class,
                PlainView.class,
                PlainWizard.class,
                LoadingWizard.class,
                PlainPage.class)
            .renderer(TestMateu.LOADS_LATER);
  }

  @AfterEach
  void close() {
    broken = false;
    mateu.close();
  }

  private String run(
      Class<?> page, String path, String action, Map<String, Object> state, String... roles) {
    var route = page.getAnnotation(UI.class).value();
    return JSON.valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route(route + path)
                    .consumedRoute(route)
                    .serverSideType(page.getName())
                    .actionId(action)
                    .componentState(state)
                    .parameters(Map.of("initiatorState", new java.util.HashMap<>(state)))
                    .build(),
                roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)))
        .toString();
  }

  private static final Map<String, Object> TYPED = Map.of("id", "G-1", "notes", "typed");

  static Stream<Arguments> plain() {
    return Stream.of(
        Arguments.of(PlainCrud.class, "/G-1/edit", "save"),
        Arguments.of(PlainCrud.class, "/new", "create"),
        Arguments.of(PlainDrawer.class, "", "save"),
        Arguments.of(PlainDrawer.class, "", "save-and-next"),
        Arguments.of(PlainDrawer.class, "", "create"),
        Arguments.of(PlainView.class, "/edit", "save"),
        Arguments.of(PlainPage.class, "", "store"));
  }

  static Stream<Arguments> loading() {
    return Stream.of(
        Arguments.of(LoadingCrud.class, "/G-1/edit", "save"),
        Arguments.of(LoadingCrud.class, "/new", "create"),
        Arguments.of(LoadingDrawer.class, "", "save"),
        Arguments.of(LoadingDrawer.class, "", "save-and-next"),
        Arguments.of(LoadingDrawer.class, "", "create"));
  }

  @ParameterizedTest
  @MethodSource("plain")
  void aFormWithNothingThatLoadsIsSavedAsEver(Class<?> page, String path, String save) {
    for (var renderer : new String[] {TestMateu.LOADS_LATER, null}) {
      mateu.renderer(renderer);
      SAVED.clear();
      run(page, path, save, TYPED);
      assertThat(SAVED).as("renderer %s", renderer).containsExactly("typed");
    }
  }

  @ParameterizedTest
  @MethodSource("loading")
  void aFormWithSuchAPartIsNotSavedWhenItCannotBeChecked(Class<?> page, String path, String save) {
    broken = true;
    for (var renderer : new String[] {TestMateu.LOADS_LATER, null}) {
      mateu.renderer(renderer);
      assertThat(run(page, path, save, TYPED)).as("renderer %s", renderer).contains(UNCHECKED);
    }
    assertThat(SAVED).isEmpty();
  }

  @ParameterizedTest
  @MethodSource("loading")
  void whoGetsThePartSaves(Class<?> page, String path, String save) {
    assertThat(run(page, path, save, TYPED)).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
    run(page, path, save, TYPED, "editor");
    assertThat(SAVED).containsExactly("typed");
  }

  @Test
  void theStepBeingLeftIsLookedAt() {
    Map<String, Object> first = Map.of("position", 0, "first-notes", "typed");
    Map<String, Object> last = Map.of("position", 1, "last-notes", "typed");
    assertThat(run(LoadingWizard.class, "", "next", first)).contains(REFUSAL);
    assertThat(run(LoadingWizard.class, "", "next", first, "editor")).doesNotContain(REFUSAL);
    assertThat(run(LoadingWizard.class, "", "finish", last)).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
    assertThat(run(LoadingWizard.class, "", "finish", last, "editor")).doesNotContain(REFUSAL);
    run(PlainWizard.class, "", "next", first);
    run(PlainWizard.class, "", "finish", last);
    assertThat(SAVED).containsExactly("finished", "finished");
  }

  /** The same bytes, and the same saves, whatever the renderer says of itself. */
  @Test
  void anAppWithNothingThatLoadsDoesNotDependOnTheRenderer() {
    var answers = new java.util.TreeMap<String, List<String>>();
    for (var renderer : new String[] {null, "other/1 wire/3.0 flows/1", TestMateu.LOADS_LATER}) {
      mateu.renderer(renderer);
      SAVED.clear();
      var said = new ArrayList<String>();
      said.add(run(PlainCrud.class, "/G-1/edit", "", Map.of("id", "G-1")));
      said.add(run(PlainCrud.class, "/G-1/edit", "save", TYPED));
      said.add(run(PlainCrud.class, "/new", "create", Map.of("id", "G-9", "notes", "typed")));
      said.add(run(PlainView.class, "/edit", "save", TYPED));
      said.add(run(PlainPage.class, "", "store", TYPED));
      said.add(SAVED.toString());
      answers.put(String.valueOf(renderer), said);
    }
    var all = List.copyOf(answers.values());
    var seal = "\"_(page|root)?[sS]eal\":\"[^\"]*\"";
    for (var other : all) {
      for (var i = 0; i < other.size(); i++) {
        assertThat(other.get(i).replaceAll(seal, ""))
            .isEqualTo(all.get(0).get(i).replaceAll(seal, ""));
      }
    }
    assertThat(all.get(0).get(5)).contains("typed");
  }

  @Test
  void aFormThatDeclaresOneKeyIsNotSavedUncheckedEither() {
    broken = true;
    mateu.renderer(null);
    assertThat(run(LoadingOneCrud.class, "/G-1/edit", "save", TYPED)).contains(UNCHECKED);
    assertThat(SAVED).isEmpty();
  }

  @Test
  void whatIsSaidDrawingAFormWithNoLoadKeepsNobodyFromSaving() {
    refusing = true;
    mateu.renderer(null);
    run(InCodePage.class, "", "store", Map.of("notes", "typed"));
    assertThat(refusing).isFalse();
    assertThat(SAVED).containsExactly("typed");
  }

  /** The app's code runs as often as in 3.3: once, for the save. */
  @Test
  void aViewWithNothingThatLoadsIsNotDrawnAgain() {
    for (var renderer : new String[] {TestMateu.LOADS_LATER, null, "other/1 wire/3.0"}) {
      mateu.renderer(renderer);
      READ.set(0);
      run(PlainView.class, "/edit", "save", TYPED);
      assertThat(READ).as("renderer %s", renderer).hasValue(1);
    }
  }
}
