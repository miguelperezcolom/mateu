package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import io.mateu.core.testutil.TestMateu;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.fluent.Component;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A view rebuilt from the client's state has no components (state carries values only), so a field
 * typed {@link Component} is null; drawing it must not fail.
 */
class NullComponentFieldSyncTest {

  @SuppressWarnings("unused")
  @UI("/null-component/plain")
  public static class PlainPage {
    String name = "n";
    Component diagram;
  }

  @SuppressWarnings("unused")
  @UI("/null-component/tab")
  public static class TabbedPage {
    @Tab("Data")
    String name = "n";

    @Tab("Diagram")
    Component diagram;
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(PlainPage.class, TabbedPage.class);
  }

  @Test
  void aNullComponentFieldIsAnEmptyField() {
    assertThatCode(() -> assertThat(mateu.sync("/null-component/plain")).isNotNull())
        .doesNotThrowAnyException();
  }

  @Test
  void aNullComponentFieldInsideATabIsAnEmptyField() {
    assertThatCode(() -> assertThat(mateu.sync("/null-component/tab")).isNotNull())
        .doesNotThrowAnyException();
  }
}
