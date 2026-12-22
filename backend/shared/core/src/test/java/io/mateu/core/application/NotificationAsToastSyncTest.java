package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.NotificationVariantDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Fab;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Notification;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A {@code Notification} returned from an action is a toast. It used to travel as a fragment that
 * REPLACED the component that ran the action: the toast showed and the buttons that asked for it
 * were gone (the Explorer's Notification page). Own TestMateu: a root app changes route resolution.
 */
class NotificationAsToastSyncTest {

  @SuppressWarnings("unused")
  @UI("")
  @Title("Notification app")
  public static class NotifyingApp {

    @Menu String home = "/";

    @Fab(icon = "vaadin:download", label = "Export")
    public Notification export() {
      return new Notification("Catalogue exported", "1,284 records were written to catalogue.csv.");
    }

    @Fab(icon = "vaadin:list", label = "Both")
    public List<Object> both() {
      return List.of(new Notification("Saved"), new io.mateu.uidl.data.Message("And a message"));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(NotifyingApp.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private io.mateu.dtos.UIIncrementDto run(String actionId) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("")
            .serverSideType(NotifyingApp.class.getName())
            .actionId(actionId)
            .initiatorComponentId("")
            .componentState(Map.of())
            .build());
  }

  @Test
  void aReturnedNotificationIsAToastAndReplacesNothing() {
    var increment = run("export");
    assertThat(increment.fragments()).isEmpty();
    assertThat(increment.messages()).hasSize(1);
    var toast = increment.messages().get(0);
    assertThat(toast.title()).isEqualTo("Catalogue exported");
    assertThat(toast.text()).isEqualTo("1,284 records were written to catalogue.csv.");
    assertThat(toast.variant()).isEqualTo(NotificationVariantDto.info);
  }

  @Test
  void aNotificationInAListIsAToastToo() {
    var increment = run("both");
    assertThat(increment.messages())
        .extracting(m -> m.text())
        .containsExactly("Saved", "And a message");
  }
}
