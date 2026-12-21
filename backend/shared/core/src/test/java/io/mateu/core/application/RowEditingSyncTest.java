package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.PairDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Positive;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A small row with nothing declared is edited in the grid: its cells are inputs, "+" appends an
 * empty row with no form, the form's save checks the cells and drops the rows left empty.
 */
class RowEditingSyncTest {

  public record Line(@NotEmpty String concept, @Positive int quantity) {}

  @UI("/row-editing")
  public static class Invoice {
    static List<Line> saved;
    public List<Line> lines = new ArrayList<>(List.of(new Line("Room", 2)));

    @Button
    public Message save() {
      saved = lines;
      return Message.success("saved");
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Invoice.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(String actionId, List<Map<String, Object>> lines) {
    Invoice.saved = null;
    return mateu.run(
        RunActionRqDto.builder()
            .route("/row-editing")
            .consumedRoute("/row-editing")
            .actionId(actionId)
            .serverSideType(Invoice.class.getName())
            .componentState(new HashMap<>(Map.of("lines", lines)))
            .build());
  }

  private static Map<String, Object> row(Object number, String concept, int quantity) {
    return new HashMap<>(Map.of("_rowNumber", number, "concept", concept, "quantity", quantity));
  }

  @Test
  void theCellsAreInputsWithTheirOwnChecksAndThereIsNoEditButton() {
    var lines =
        WireWalk.all(mateu.sync("/row-editing"), FormFieldDto.class).stream()
            .filter(f -> "lines".equals(f.fieldId()))
            .findFirst()
            .orElseThrow();
    assertThat(lines.inlineEditing()).isTrue();
    var columns = WireWalk.all(mateu.sync("/row-editing"), GridColumnDto.class);
    assertThat(columns).extracting(GridColumnDto::id).containsExactly("concept", "quantity");
    assertThat(columns).allMatch(GridColumnDto::editable);
    assertThat(lines.attributes())
        .filteredOn(a -> "rowValidations".equals(a.key()))
        .extracting(PairDto::value)
        .singleElement()
        .asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.list(Map.class))
        .extracting(v -> v.get("fieldId"), v -> v.get("message"))
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("concept", "Cannot be empty"),
            org.assertj.core.groups.Tuple.tuple("quantity", "must be greater than 0"));
  }

  @Test
  @SuppressWarnings("unchecked")
  void addAppendsAnEmptyRowAndOpensNoForm() {
    var answer = run("lines_add", List.of(row(0, "Room", 2)));
    assertThat(answer.fragments()).hasSize(1);
    var rows =
        (List<Map<String, Object>>)
            ((Map<String, Object>) answer.fragments().get(0).state()).get("lines");
    assertThat(rows).hasSize(2);
    assertThat(rows.get(1)).containsEntry("quantity", 0).containsEntry("concept", null);
    assertThat(rows.get(1).get("_rowNumber")).isInstanceOf(String.class);
    assertThat(rows.get(1)).containsEntry("_initial", Map.of());
  }

  @Test
  void savingRefusesABrokenCellAndSaysWhichRow() {
    var refused = run("save", List.of(row(0, "Room", 2), row(1, "", 0)));
    assertThat(Invoice.saved).isNull();
    assertThat(refused.messages()).hasSize(1);
    assertThat(refused.messages().get(0).text())
        .contains("Lines 2 · Concept: ", "Lines 2 · Quantity: ")
        .doesNotContain("Lines 1");
  }

  @Test
  void savingDropsTheRowsLeftEmpty() {
    var added = row("a-uuid", "", 0);
    added.put("_initial", Map.of());
    run("save", List.of(row(0, "Room", 2), added));
    assertThat(Invoice.saved).containsExactly(new Line("Room", 2));
  }
}
