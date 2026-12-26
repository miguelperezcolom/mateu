package io.mateu.core.application;

import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.assertj.core.api.SoftAssertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** What a page's own file locks for a caller stays as it was, however its values are posted. */
class LevelLockedByFileTest {

  static final List<String> SAVED = new ArrayList<>();

  public static class Terms {
    public String notes = "stored notes";
    public String other = "stored other";
  }

  @UI("/file-host")
  @UISpec("specs/ui/host.yaml")
  public static class FileHost {
    public String title = "stored title";

    @Tab(value = "Terms", load = Tab.Load.ON_OPEN)
    public Terms terms = new Terms();

    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(title + "|" + terms.notes + "|" + terms.other);
    }
  }

  /** Its file says it by the page's address: the class names none. */
  @UI("/route-host")
  public static class RouteHost {
    public String title = "stored title";

    @Tab(value = "Terms", load = Tab.Load.ON_OPEN)
    public Terms terms = new Terms();

    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(title + "|" + terms.notes + "|" + terms.other);
    }
  }

  @UI("/annotated-host")
  public static class AnnotatedHost {
    public String title = "stored title";

    @ReadOnlyUnless(roles = "boss")
    @Tab(value = "Terms", load = Tab.Load.ON_OPEN)
    public Terms terms = new Terms();

    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(title + "|" + terms.notes + "|" + terms.other);
    }
  }

  /** A level whose blank part would keep its user from saving, if they could change it. */
  public static class LoadingTerms {
    public String notes = "stored notes";
    public String other = "stored other";

    @Load(
        url = "/filled",
        proxy = true,
        into = {"notes", "other"})
    public Component part = Card.builder().id("part").content(new Text("Terms")).build();
  }

  @UI("/loading-host")
  public static class LoadingHost {
    public String title = "stored title";

    @Tab(value = "Terms", load = Tab.Load.ON_OPEN)
    public LoadingTerms terms = new LoadingTerms();

    @Button
    @Action(validationRequired = true)
    public void store() {
      SAVED.add(title + "|" + terms.notes + "|" + terms.other);
    }
  }

  static String file(String locked) {
    var out = new StringBuilder("layout:\n  type: VerticalLayout\n  content:\n");
    for (var id : new String[] {"title", "terms", "terms-notes", "terms-other"}) {
      out.append("    - {type: FormField, id: ").append(id).append(", dataType: string");
      out.append(id.equals(locked) ? ", readOnlyUnless: {roles: [boss]}" : "").append("}\n");
    }
    return out.append("    - {type: Button, label: Store, actionId: store}\n").toString();
  }

  @TempDir Path dir;

  private String renderer;

  private String saved(
      Class<?> host, String locked, String role, boolean resolvers, Map<String, Object> state) {
    SAVED.clear();
    SpecsDir.write(
        dir,
        Map.of(
            "host.yaml",
            file(locked),
            "route-host.yaml",
            "viewModel: " + RouteHost.class.getName() + "\n" + file(locked),
            "loading-host.yaml",
            "viewModel: " + LoadingHost.class.getName() + "\n" + file(locked)));
    return SpecsDir.over(
        dir,
        cl -> {
          Class<?>[] uis = {
            FileHost.class, RouteHost.class, AnnotatedHost.class, LoadingHost.class
          };
          try (var mateu =
              resolvers ? TestMateu.withCompiledRouteResolvers(uis) : TestMateu.withUis(uis)) {
            mateu.renderer(renderer);
            var route = host.getAnnotation(UI.class).value();
            mateu.run(
                RunActionRqDto.builder()
                    .route(route)
                    .consumedRoute(route)
                    .serverSideType(host.getName())
                    .actionId("store")
                    .componentState(state)
                    .parameters(Map.of())
                    .build(),
                TestIdentities.headersWithRoles(role));
          }
          return String.join(";", SAVED);
        });
  }

  private static Map<String, Object> posted(String how) {
    Map<String, Object> level = Map.of("notes", "typed", "other", "typed");
    return switch (how) {
      case "island" -> Map.of("title", "typed", "_islands", Map.of("terms", level));
      case "nested" -> Map.of("title", "typed", "terms", level);
      default -> Map.of("title", "typed", "terms-notes", "typed", "terms-other", "typed");
    };
  }

  @ParameterizedTest(name = "{0} locks {1}, posted {2}")
  @CsvSource({
    "route,terms,island,typed|stored notes|stored other",
    "route,terms,flat,typed|stored notes|stored other",
    "route,terms,nested,typed|stored notes|stored other",
    "route,terms-notes,island,typed|stored notes|typed",
    "route,terms-notes,flat,typed|stored notes|typed",
    "route,terms-notes,nested,typed|stored notes|typed",
    "route,title,island,stored title|typed|typed",
    "file,terms,island,typed|stored notes|stored other",
    "file,terms,flat,typed|stored notes|stored other",
    "file,terms,nested,typed|stored notes|stored other",
    "file,terms-notes,island,typed|stored notes|typed",
    "file,terms-notes,flat,typed|stored notes|typed",
    "file,terms-notes,nested,typed|stored notes|typed",
    "file,title,island,stored title|typed|typed",
    "annotation,terms,island,typed|stored notes|stored other"
  })
  void whatIsLockedStaysAsItWas(String by, String locked, String how, String expected) {
    var host =
        switch (by) {
          case "file" -> FileHost.class;
          case "route" -> RouteHost.class;
          default -> AnnotatedHost.class;
        };
    var softly = new SoftAssertions();
    for (var resolvers : new boolean[] {false, true}) {
      // who has the role changes it all
      softly
          .assertThat(saved(host, locked, "boss", resolvers, posted(how)))
          .as("%s boss resolvers=%s", how, resolvers)
          .isEqualTo("typed|typed|typed");
      softly
          .assertThat(saved(host, locked, "clerk", resolvers, posted(how)))
          .as("%s clerk resolvers=%s", how, resolvers)
          .isEqualTo(expected);
    }
    softly.assertAll();
  }

  @Test
  void aLevelTheFileLocksNeitherKeepsItsHostFromSavingNorIsWritten() {
    for (var one : new String[] {TestMateu.LOADS_LATER, null}) {
      renderer = one;
      for (var resolvers : new boolean[] {false, true}) {
        org.assertj.core.api.Assertions.assertThat(
                saved(LoadingHost.class, "terms", "clerk", resolvers, posted("island")))
            .as("renderer %s, resolvers %s", one, resolvers)
            .isEqualTo("typed|stored notes|stored other");
        // who may change it does, unless their renderer was given a notice in its place
        org.assertj.core.api.Assertions.assertThat(
                saved(LoadingHost.class, "terms", "boss", resolvers, posted("island")))
            .as("boss, renderer %s, resolvers %s", one, resolvers)
            .isEqualTo(one == null ? "typed|stored notes|stored other" : "typed|typed|typed");
      }
    }
  }
}
