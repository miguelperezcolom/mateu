package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * An action's {@code modalTitle} travels: the title of its confirmation dialog when it has no
 * other.
 */
class ActionModalTitleSyncTest {

  @UI("/modal-title")
  public static class Page {
    public String name;

    @Button
    @Action(confirmationRequired = true, modalTitle = " Cancel the booking? ")
    public void cancel() {}

    @Button
    @Action(confirmationRequired = true, modalTitle = " ")
    public void blank() {}
  }

  private static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(Page.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static ActionDto action(String id) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route("/modal-title")
                .consumedRoute("/modal-title")
                .serverSideType(Page.class.getName())
                .actionId("")
                .initiatorComponentId("app")
                .componentState(Map.of())
                .build());
    return WireWalk.all(answer, ActionDto.class).stream()
        .filter(action -> id.equals(action.id()))
        .findFirst()
        .orElseThrow();
  }

  @Test
  void theModalTitleIsSent() {
    assertThat(action("cancel").modalTitle()).isEqualTo("Cancel the booking?");
  }

  @Test
  void aBlankOneIsNot() {
    assertThat(action("blank").modalTitle()).isNull();
  }
}
