package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The busy label of a crud's own toolbar buttons. The placement annotation says which toolbar;
 * {@code @Toolbar} and {@code @Action} on the same method say what the button reads while it runs —
 * the one of {@code @Toolbar} was ignored on these two.
 */
class ToolbarBusyLabelSyncTest {

  public static class Booking implements Identifiable {
    public String id;
    public String guest;

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/busy-toolbar")
  public static class Bookings extends AutoCrud<Booking> {
    @Override
    public CrudStore<Booking> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Booking> findById(String id) {
          var booking = new Booking();
          booking.id = id;
          booking.guest = "Ana";
          return Optional.of(booking);
        }

        @Override
        public String save(Booking entity) {
          return entity.id;
        }

        @Override
        public List<Booking> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }

    @ListToolbarButton
    @Toolbar(busyLabel = " Confirming… ")
    public void confirm(List<Booking> selection) {}

    @ListToolbarButton
    @Action(busyLabel = "Cancelling…")
    @Toolbar(busyLabel = "Not this one")
    public void cancelAll(List<Booking> selection) {}

    @ListToolbarButton
    public void export(List<Booking> selection) {}

    @ViewToolbarButton
    @Toolbar(busyLabel = "Sending…")
    public void resend(Booking booking) {}
  }

  private static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(Bookings.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static ActionDto action(String route, String id) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/busy-toolbar")
                .serverSideType(Bookings.class.getName())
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
  void aListButtonSaysWhatItIsDoing() {
    assertThat(action("/busy-toolbar", "action-on-row-confirm").busyLabel())
        .isEqualTo("Confirming…");
    assertThat(action("/busy-toolbar", "action-on-row-cancelAll").busyLabel())
        .isEqualTo("Cancelling…");
    assertThat(action("/busy-toolbar", "action-on-row-export").busyLabel()).isNull();
  }

  @Test
  void aRecordButtonSaysWhatItIsDoing() {
    assertThat(action("/busy-toolbar/B-1", "action-on-view-resend").busyLabel())
        .isEqualTo("Sending…");
    // and asks first, as @ViewToolbarButton says by default: the question was never sent
    assertThat(action("/busy-toolbar/B-1", "action-on-view-resend").confirmationRequired())
        .isTrue();
  }
}
