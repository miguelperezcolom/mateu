package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.ListToolbarButton;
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
 * Which toolbar buttons of a crud ask before they run: the ones that say so. A plain button never
 * does, on the list or on the record.
 */
class ToolbarConfirmationSyncTest {

  public record Booking(String id, String guest) implements Identifiable {}

  @UI("/asking-toolbar")
  public static class Bookings extends AutoCrud<Booking> {
    @Override
    public CrudStore<Booking> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Booking> findById(String id) {
          return Optional.of(new Booking(id, "Ada"));
        }

        @Override
        public String save(Booking entity) {
          return entity.id();
        }

        @Override
        public List<Booking> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }

    @ViewToolbarButton
    public void resend(Booking booking) {}

    @ViewToolbarButton(confirmationRequired = true)
    public void cancelBooking(Booking booking) {}

    @ViewToolbarButton
    @Action(confirmationMessage = "The guest will be told.")
    public void release(Booking booking) {}

    @ViewToolbarButton
    @Action(confirmationRequired = true)
    public void refund(Booking booking) {}

    @ListToolbarButton
    public void confirm(List<Booking> selection) {}

    @ListToolbarButton(confirmationRequired = true)
    public void cancelAll(List<Booking> selection) {}

    @ListToolbarButton
    @Action(confirmationMessage = "The guests will be told.")
    public void releaseAll(List<Booking> selection) {}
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

  private static boolean asks(String route, String id) {
    var answer =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/asking-toolbar")
                .serverSideType(Bookings.class.getName())
                .actionId("")
                .initiatorComponentId("app")
                .componentState(Map.of())
                .build());
    return WireWalk.all(answer, ActionDto.class).stream()
        .filter(action -> id.equals(action.id()))
        .findFirst()
        .orElseThrow()
        .confirmationRequired();
  }

  @Test
  void aRecordButtonAsksOnlyWhenItSaysSo() {
    assertThat(asks("/asking-toolbar/B-1", "action-on-view-resend")).isFalse();
    assertThat(asks("/asking-toolbar/B-1", "action-on-view-cancelBooking")).isTrue();
    assertThat(asks("/asking-toolbar/B-1", "action-on-view-release")).isTrue();
    assertThat(asks("/asking-toolbar/B-1", "action-on-view-refund")).isTrue();
  }

  @Test
  void aListButtonAsksOnlyWhenItSaysSoAndDeleteAlwaysDoes() {
    assertThat(asks("/asking-toolbar", "action-on-row-confirm")).isFalse();
    assertThat(asks("/asking-toolbar", "action-on-row-cancelAll")).isTrue();
    assertThat(asks("/asking-toolbar", "action-on-row-releaseAll")).isTrue();
    assertThat(asks("/asking-toolbar", "delete")).isTrue();
  }
}
