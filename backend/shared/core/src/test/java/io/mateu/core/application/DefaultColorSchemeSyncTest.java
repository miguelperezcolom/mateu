package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.ColorSchemes;
import io.mateu.core.infra.IndexPage;
import io.mateu.core.infra.MobileManifest;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.AppDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.ColorScheme;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An app's DEFAULT colour scheme: {@code @App(defaultColorScheme)} / YAML {@code
 * defaultColorScheme:} reach {@code AppDto.defaultColorScheme} ({@code "light"} / {@code "dark"},
 * null = the device's), and the served page carries {@code <meta name="mateu-color-scheme">} right
 * after {@code <head>}, ahead of the early theme script — none for {@code system}.
 */
class DefaultColorSchemeSyncTest {

  @UI("/dcs-dark")
  @App(defaultColorScheme = ColorScheme.dark)
  public static class DarkApp {
    @Menu public String home = "/dcs-home";
  }

  @UI("/dcs-light")
  @App(defaultColorScheme = ColorScheme.light)
  public static class LightApp {
    @Menu public String home = "/dcs-home";
  }

  @UI("/dcs-system")
  @App(defaultColorScheme = ColorScheme.system)
  public static class SystemApp {
    @Menu public String home = "/dcs-home";
  }

  @UI("/dcs-plain")
  @App
  public static class PlainApp {
    @Menu public String home = "/dcs-home";
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(DarkApp.class, LightApp.class, SystemApp.class, PlainApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static AppDto app(String route, Class<?> type) {
    UIIncrementDto increment =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("_empty")
                .serverSideType(type.getName())
                .actionId("")
                .initiatorComponentId("dcs_app")
                .build());
    var app = WireWalk.first(increment, AppDto.class);
    assertThat(app).as("the app shell renders").isNotNull();
    return app;
  }

  // ── the wire ────────────────────────────────────────────────────────────────

  @Test
  void anAppDeclaredDarkSaysSoOnTheWire() {
    assertThat(app("/dcs-dark", DarkApp.class).defaultColorScheme()).isEqualTo("dark");
  }

  @Test
  void anAppDeclaredLightSaysSoOnTheWire() {
    assertThat(app("/dcs-light", LightApp.class).defaultColorScheme()).isEqualTo("light");
  }

  @Test
  void systemAndUndeclaredLeaveItToTheDevice() {
    assertThat(app("/dcs-system", SystemApp.class).defaultColorScheme()).isNull();
    assertThat(app("/dcs-plain", PlainApp.class).defaultColorScheme()).isNull();
  }

  @Test
  void aYamlShellDeclaresItToo() {
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    thread.setContextClassLoader(
        new MountHomeSyncTest.SpecsOverlay(
            "dark-shell", DefaultColorSchemeSyncTest.class.getClassLoader()));
    try (var yaml = TestMateu.withUis()) {
      var increment =
          yaml.run(
              RunActionRqDto.builder().route("/").consumedRoute("_empty").actionId("").build());
      assertThat(WireWalk.first(increment, AppDto.class).defaultColorScheme()).isEqualTo("dark");
    } finally {
      thread.setContextClassLoader(previous);
    }
  }

  @Test
  void aCodeShellsOwnValueIsItsSource() {
    var shell = AppShell.builder().title("Code").defaultColorScheme(ColorScheme.dark).build();
    assertThat(MobileManifest.sourceOf(shell).colorScheme()).isEqualTo("dark");
    var system = AppShell.builder().title("Code").defaultColorScheme(ColorScheme.system).build();
    assertThat(MobileManifest.sourceOf(system).colorScheme()).isNull();
    assertThat(MobileManifest.sourceOf(AppShell.builder().title("Code").build()).colorScheme())
        .isNull();
  }

  // ── the served page ─────────────────────────────────────────────────────────

  static final String PAGE =
      """
      <html><head><!-- AQUIFAVICON --><script src="/assets/mateu-theme.js"></script>\
      <title>AQUIELTITULODELAPAGINA</title></head>
      <body><!-- AQUIUI --><mateu-ui></mateu-ui><!-- HASTAAQUIUI --></body></html>
      """;

  private static String served(Class<?> ui) {
    return IndexPage.render(PAGE, IndexPage.Spec.of("/x", "X").withUiId(ui.getName()));
  }

  @Test
  void theServedPageCarriesTheSchemeAheadOfTheThemeScript() {
    var html = served(DarkApp.class);
    assertThat(html).contains("<head><meta name=\"mateu-color-scheme\" content=\"dark\">");
    assertThat(html.indexOf("mateu-color-scheme")).isLessThan(html.indexOf("mateu-theme.js"));
    assertThat(served(LightApp.class))
        .contains("<meta name=\"mateu-color-scheme\" content=\"light\">");
  }

  @Test
  void aSystemPageCarriesNoMeta() {
    assertThat(served(SystemApp.class)).doesNotContain("mateu-color-scheme");
    assertThat(served(PlainApp.class)).doesNotContain("mateu-color-scheme");
  }

  @Test
  void aYamlMountsPageSourceCarriesTheShellsScheme() {
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    thread.setContextClassLoader(
        new MountHomeSyncTest.SpecsOverlay(
            "dark-shell", DefaultColorSchemeSyncTest.class.getClassLoader()));
    try {
      var loader = new io.mateu.core.application.runaction.YamlAppLoader();
      var shell = loader.load("shell.yaml");
      assertThat(shell).isNotNull();
      assertThat(shell.defaultColorScheme()).isEqualTo(ColorScheme.dark);
      assertThat(MobileManifest.sourceOf(shell).colorScheme()).isEqualTo("dark");
    } finally {
      thread.setContextClassLoader(previous);
    }
  }

  // ── ColorSchemes.head ───────────────────────────────────────────────────────

  @Test
  void headPutsTheMetaRightAfterTheOpeningHeadTag() {
    assertThat(ColorSchemes.head("<html><head lang=\"x\"><script></script></head></html>", "dark"))
        .isEqualTo(
            "<html><head lang=\"x\"><meta name=\"mateu-color-scheme\" content=\"dark\">"
                + "<script></script></head></html>");
  }

  @Test
  void headLeavesThePageAloneWhenThereIsNothingToSay() {
    var page = "<html><head></head></html>";
    assertThat(ColorSchemes.head(page, null)).isEqualTo(page);
    assertThat(ColorSchemes.head(page, "system")).isEqualTo(page);
    assertThat(ColorSchemes.head(page, "\"><script>")).isEqualTo(page);
    assertThat(ColorSchemes.head("<html><body></body></html>", "dark"))
        .isEqualTo("<html><body></body></html>");
    assertThat(ColorSchemes.head(null, "dark")).isNull();
  }

  @Test
  void headDoesNotWriteItTwice() {
    var once = ColorSchemes.head("<html><head></head></html>", "dark");
    assertThat(ColorSchemes.head(once, "light")).isEqualTo(once);
  }

  @Test
  void headIgnoresATagThatOnlyStartsLikeHead() {
    assertThat(ColorSchemes.head("<html><header></header><head></head></html>", "dark"))
        .isEqualTo(
            "<html><header></header><head><meta name=\"mateu-color-scheme\" content=\"dark\">"
                + "</head></html>");
  }

  @Test
  void wireValueAndOfUi() {
    assertThat(ColorSchemes.wireValue(ColorScheme.dark)).isEqualTo("dark");
    assertThat(ColorSchemes.wireValue(ColorScheme.light)).isEqualTo("light");
    assertThat(ColorSchemes.wireValue(ColorScheme.system)).isNull();
    assertThat(ColorSchemes.wireValue(null)).isNull();
    assertThat(ColorSchemes.ofUi(DarkApp.class.getName())).isEqualTo("dark");
    assertThat(ColorSchemes.ofUi(String.class.getName())).isNull();
    assertThat(ColorSchemes.ofUi("no.such.Class")).isNull();
    assertThat(ColorSchemes.ofUi(" ")).isNull();
    assertThat(ColorSchemes.ofUi(null)).isNull();
  }
}
