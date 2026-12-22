package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Fab;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ConfirmDialog;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Text;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Overlays returned from actions carry their own wire ids. Undeclared ones shared {@code
 * "fieldId"}, and the client refreshes an open overlay with the same id in place instead of
 * stacking a second one: a modal opened over a modeless dialog REPLACED it, and its Close then
 * closed nothing (the Explorer's Dialog page). Own TestMateu: a root app changes route resolution.
 */
class OverlayIdsSyncTest {

  @SuppressWarnings("unused")
  @UI("")
  @Title("Overlay app")
  public static class OverlayApp {

    @Menu String home = "/";

    @Fab(icon = "vaadin:notebook", label = "Notes")
    public Dialog notes() {
      return Dialog.builder().headerTitle("Notes").modeless(true).content(new Text("n")).build();
    }

    @Fab(icon = "vaadin:picture", label = "Painting")
    public Dialog painting() {
      return Dialog.builder().headerTitle("The Starry Night").content(new Text("p")).build();
    }

    @Fab(icon = "vaadin:trash", label = "Delete")
    public ConfirmDialog delete() {
      return ConfirmDialog.builder().header("Delete?").confirmActionId("doDelete").build();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(OverlayApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private String overlayId(String actionId) {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("")
                .serverSideType(OverlayApp.class.getName())
                .actionId(actionId)
                .initiatorComponentId("")
                .componentState(Map.of())
                .build());
    assertThat(increment.fragments()).hasSize(1);
    return increment.fragments().get(0).component().id();
  }

  @Test
  void twoUndeclaredOverlaysHaveTheirOwnIdsSoTheSecondStacksOnTheFirst() {
    assertThat(overlayId("notes")).isNotEqualTo("fieldId").isNotEqualTo(overlayId("painting"));
    assertThat(overlayId("delete")).isNotEqualTo("fieldId");
  }

  @Test
  void theSameDialogAgainKeepsItsIdSoItRefreshesInPlace() {
    assertThat(overlayId("notes")).isEqualTo(overlayId("notes"));
  }
}
