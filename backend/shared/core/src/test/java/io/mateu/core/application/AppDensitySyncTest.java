package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.AppDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Density;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * App-wide density (wave 1 §1, D-1): {@code @App(density = COMPACT)} travels as {@code
 * AppDto.density = "compact"}, the user's switch ({@code densityToggle}) is off unless the app
 * turns it on, and a default app sends neither — its wire is unchanged.
 */
class AppDensitySyncTest {

  @SuppressWarnings("unused")
  @UI("/density-plain")
  @Title("Plain")
  @App
  public static class PlainApp {
    @Menu String home = "/";
  }

  @SuppressWarnings("unused")
  @UI("/density-compact")
  @Title("Compact")
  @App(density = Density.COMPACT)
  public static class CompactApp {
    @Menu String home = "/";
  }

  @SuppressWarnings("unused")
  @UI("/density-dense")
  @Title("Dense")
  @App(density = Density.DENSE)
  public static class DenseApp {
    @Menu String home = "/";
  }

  @SuppressWarnings("unused")
  @UI("/density-toggle")
  @Title("Toggle")
  @App(densityToggle = true)
  public static class ToggleApp {
    @Menu String home = "/";
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(PlainApp.class, CompactApp.class, DenseApp.class, ToggleApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private AppDto app(String route) {
    return FullSyncPipelineTest.findMetadata(
        mateu.sync(route).fragments().get(0).component(), AppDto.class);
  }

  @Test
  void aDefaultAppSendsNoDensityAndNoSwitch() {
    var app = app("/density-plain");
    assertThat(app.density()).isNull();
    assertThat(app.densityToggle()).isFalse();
  }

  @Test
  void aCompactAppSaysSoAndOffersNoSwitchByDefault() {
    var app = app("/density-compact");
    assertThat(app.density()).isEqualTo("compact");
    assertThat(app.densityToggle()).isFalse();
  }

  @Test
  void aDenseAppSaysSo() {
    assertThat(app("/density-dense").density()).isEqualTo("dense");
  }

  @Test
  void theUsersSwitchIsOnlyThereWhenTheAppTurnsItOn() {
    var app = app("/density-toggle");
    assertThat(app.density()).isNull();
    assertThat(app.densityToggle()).isTrue();
  }

  @Test
  void aYamlShellReadsBothSpellings() {
    assertThat(io.mateu.core.application.runaction.YamlAppLoader.densityOf(" compact "))
        .isEqualTo(Density.COMPACT);
    assertThat(io.mateu.core.application.runaction.YamlAppLoader.densityOf("COMPACT"))
        .isEqualTo(Density.COMPACT);
    assertThat(io.mateu.core.application.runaction.YamlAppLoader.densityOf("dense"))
        .isEqualTo(Density.DENSE);
    assertThat(io.mateu.core.application.runaction.YamlAppLoader.densityOf("airy"))
        .isEqualTo(Density.DEFAULT);
    assertThat(io.mateu.core.application.runaction.YamlAppLoader.densityOf(null))
        .isEqualTo(Density.DEFAULT);
  }
}
