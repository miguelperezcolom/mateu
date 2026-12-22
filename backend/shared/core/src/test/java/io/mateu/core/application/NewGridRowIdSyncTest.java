package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.valuegenerators.UUIDValueGenerator;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.GeneratedValue;
import io.mateu.uidl.annotations.MasterDetail;
import io.mateu.uidl.annotations.UI;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The {@code id} of a row of a grid field. A crud's creation form hides a technical id because the
 * store assigns it; nothing assigns the id of a row, so the editor of a new row asks for it —
 * hidden, a row whose id is required could not be added.
 */
class NewGridRowIdSyncTest {

  public static class Room {
    @NotEmpty public String id;
    public String name;
  }

  public static class Extra {
    @GeneratedValue(UUIDValueGenerator.class)
    public String id;

    public String name;
  }

  @UI("/row-id")
  public static class Hotel {
    @MasterDetail(minHeightWhenDetailVisible = "16rem")
    public List<Room> rooms = List.of();

    @MasterDetail(minHeightWhenDetailVisible = "16rem")
    public List<Extra> extras = List.of();
  }

  private static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(Hotel.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static List<FormFieldDto> editorOf(String action) {
    return WireWalk.all(
        mateu.run(
            RunActionRqDto.builder()
                .route("/row-id")
                .consumedRoute("/row-id")
                .serverSideType(Hotel.class.getName())
                .actionId(action)
                .initiatorComponentId("app")
                .parameters(Map.of())
                .componentState(Map.of("rooms", List.of(), "extras", List.of()))
                .build()),
        FormFieldDto.class);
  }

  @Test
  void theEditorOfANewRowAsksForItsId() {
    assertThat(editorOf("rooms_add"))
        .filteredOn(field -> "id".equals(field.fieldId()))
        .singleElement()
        .satisfies(
            field -> {
              assertThat(field.readOnly()).isFalse();
              assertThat(field.required()).isTrue();
            });
  }

  @Test
  void aGeneratedIdIsShownAndNotAskedFor() {
    assertThat(editorOf("extras_add"))
        .filteredOn(field -> "id".equals(field.fieldId()))
        .singleElement()
        .satisfies(field -> assertThat(field.readOnly()).isTrue());
  }
}
