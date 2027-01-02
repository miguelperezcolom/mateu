package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.NotCreatable;
import io.mateu.uidl.annotations.NotDeletable;
import io.mateu.uidl.annotations.UI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** {@code @NotCreatable} / {@code @NotDeletable} on a list field: its rows are all there are. */
class FixedRowsSyncTest {

  public static class Guest {
    public String name;
  }

  @UI("/stay")
  public static class Stay {
    @NotCreatable @NotDeletable List<Guest> guests = new ArrayList<>();
    List<Guest> visitors = new ArrayList<>();
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Stay.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(String action) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/stay")
            .consumedRoute("")
            .actionId(action)
            .componentState(
                Map.of(
                    "guests", List.of(Map.of("name", "Ann", "_rowNumber", 0)),
                    "visitors", List.of(Map.of("name", "Bob", "_rowNumber", 0))))
            .parameters(Map.of())
            .serverSideType(Stay.class.getName())
            .initiatorComponentId("x")
            .build());
  }

  @Test
  void theFieldSaysItsRowsAreFixedAndOffersNeitherAction() {
    var page = mateu.sync("/stay");
    var fields = new ArrayList<FormFieldDto>();
    FieldKindsSyncTest.walk(page.fragments().get(0).component(), FormFieldDto.class, fields);
    var guests =
        fields.stream().filter(f -> "guests".equals(f.fieldId())).findFirst().orElseThrow();
    assertThat(guests.rowsNotCreatable()).isTrue();
    assertThat(guests.rowsNotDeletable()).isTrue();
    var visitors =
        fields.stream().filter(f -> "visitors".equals(f.fieldId())).findFirst().orElseThrow();
    assertThat(visitors.rowsNotCreatable()).isFalse();
    assertThat(visitors.rowsNotDeletable()).isFalse();
    assertThat(page.toString())
        .contains("visitors_add", "visitors_remove", "guests_move-up")
        .doesNotContain("guests_add", "guests_create", "guests_remove");
  }

  @Test
  void aRowActionItDoesNotOfferChangesNothing() {
    assertThat(run("visitors_add").fragments()).isNotEmpty();
    for (var action : List.of("guests_add", "guests_create", "guests_remove")) {
      var answer = run(action);
      assertThat(answer.fragments().toString()).as(action).doesNotContain("_rowNumber");
    }
  }
}
