package io.mateu.uidl.data;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The wave 2 MatrixGrid helpers: the month × day strip and the selection / edits readers. */
class MatrixHelpersTest {

  private static HttpRequest fake(RunActionRqDto rq) {
    return new HttpRequest() {
      @Override
      public RunActionRqDto runActionRq() {
        return rq;
      }

      @Override
      public String getParameterValue(String name) {
        return null;
      }

      @Override
      public List<String> getParameterValues(String name) {
        return List.of();
      }

      @Override
      public Object getAttribute(String key) {
        return null;
      }

      @Override
      public void setAttribute(String key, Object value) {}

      @Override
      public String getHeaderValue(String key) {
        return null;
      }

      @Override
      public List<String> getHeaderValues(String key) {
        return List.of();
      }

      @Override
      public String path() {
        return "";
      }

      @Override
      public List<String> getParameterNames() {
        return List.of();
      }
    };
  }

  @Test
  void theStripHasThirtyOneDaysAndBlanksTheOnesAMonthLacks() {
    var strip =
        MatrixGrid.monthDayStrip(
            "s",
            YearMonth.of(2026, 2),
            YearMonth.of(2026, 3),
            d -> d.getDayOfMonth() == 2 ? null : MatrixCell.of(1));
    assertThat(strip.columns()).hasSize(31);
    assertThat(strip.selection()).isEqualTo(MatrixSelectionMode.rowRange);
    var rows = strip.sections().get(0).rows();
    assertThat(rows).extracting(MatrixRow::id).containsExactly("2026-02", "2026-03");
    assertThat(rows.get(0).label()).isEqualTo("February 2026");
    assertThat(rows.get(0).cells().get(1).value()).isEmpty();
    assertThat(rows.get(0).cells().get(28).disabled()).isTrue();
    var spanish =
        MatrixGrid.monthDayStrip(
            "s",
            YearMonth.of(2026, 5),
            YearMonth.of(2026, 5),
            d -> MatrixCell.of(""),
            Locale.of("es"));
    assertThat(spanish.sections().get(0).rows().get(0).label()).isEqualTo("Mayo 2026");
    assertThat(MatrixGrid.dayColumnId(7)).isEqualTo("d7");
    assertThat(MatrixGrid.monthRowId(YearMonth.of(2026, 1))).isEqualTo("2026-01");
  }

  @Test
  void theEditorsAndFactoriesSayWhatTheyAre() {
    assertThat(MatrixEditor.integer().type()).isEqualTo("integer");
    assertThat(MatrixEditor.integer(0, 30).max()).isEqualTo(30d);
    assertThat(MatrixEditor.integer(null, null).min()).isNull();
    assertThat(MatrixEditor.number().type()).isEqualTo("number");
    assertThat(MatrixEditor.text().type()).isEqualTo("text");
    assertThat(MatrixLegendItem.mark("x", "info").kind()).isEqualTo(MatrixLegendKind.mark);
    assertThat(MatrixLegendItem.fill("x", "info").kind()).isEqualTo(MatrixLegendKind.fill);
    assertThat(new MatrixSelectionAction("a", "A").icon()).isNull();
    assertThat(MatrixCell.none().disabled()).isTrue();
    assertThat(MatrixCell.of(null).value()).isEmpty();
    assertThat(new MatrixCell("1", "info", false).mark()).isNull();
    assertThat(new MatrixColumn("c", "C").past()).isFalse();
    assertThat(new MatrixRow("r", "R", List.of(), true, false).children()).isNullOrEmpty();
    assertThat(new MatrixSection("s", "S", false, List.of()).header()).isNull();
    assertThat(new MatrixGrid("g", null, List.of(), List.of(), null, null, null, null).editMode())
        .isNull();
    assertThat(new MatrixToneRule("value < 0", "danger").tone()).isEqualTo("danger");
  }

  @Test
  void theSelectionIsReadFromTheParameterThenTheInitiatorThenTheState() {
    var entry = List.of(Map.of("rowId", "2026-02", "columnIds", List.of("d28", "d29", "x", "dz")));
    var byParameter =
        fake(
            RunActionRqDto.builder()
                .parameters(Map.of("_selection", entry))
                .componentState(Map.of())
                .build());
    assertThat(MatrixSelection.from(byParameter, "g")).hasSize(4);
    assertThat(MatrixSelection.dates(byParameter, "g")).containsExactly(LocalDate.of(2026, 2, 28));

    var byInitiator =
        fake(
            RunActionRqDto.builder()
                .parameters(Map.of("initiatorState", Map.of("g_selection", entry)))
                .componentState(Map.of())
                .build());
    assertThat(MatrixSelection.from(byInitiator, "g")).hasSize(4);

    var byState =
        fake(RunActionRqDto.builder().componentState(Map.of("g_selection", entry)).build());
    assertThat(MatrixSelection.from(byState, "g"))
        .extracting(MatrixSelection.Cell::columnId)
        .startsWith("d28");
    assertThat(MatrixSelection.from(fake(null), "g")).isEmpty();
    assertThat(MatrixSelection.from(null, "g")).isEmpty();
    assertThat(MatrixSelection.from(fake(RunActionRqDto.builder().build()), "g")).isEmpty();
    var withNulls = new java.util.ArrayList<Object>();
    withNulls.add(null);
    assertThat(MatrixSelection.cellsOf(List.of(Map.of("rowId", "r", "columnIds", withNulls))))
        .isEmpty();
    assertThat(MatrixSelection.stateKey("g")).isEqualTo("g_selection");
  }

  @Test
  void theEditsAreReadFromTheStateThenTheInitiator() {
    var row = new LinkedHashMap<String, Object>();
    row.put("c1", 5);
    row.put("c2", null);
    var edits = Map.of("r", row);
    var byState = fake(RunActionRqDto.builder().componentState(Map.of("g_edits", edits)).build());
    assertThat(MatrixEdits.from(byState, "g"))
        .containsExactly(new MatrixEdits.Edit("r", "c1", "5"), new MatrixEdits.Edit("r", "c2", ""));
    var byInitiator =
        fake(
            RunActionRqDto.builder()
                .parameters(Map.of("initiatorState", Map.of("g_edits", edits)))
                .componentState(Map.of())
                .build());
    assertThat(MatrixEdits.from(byInitiator, "g")).hasSize(2);
    assertThat(MatrixEdits.from(fake(RunActionRqDto.builder().build()), "g")).isEmpty();
    assertThat(MatrixEdits.from(null, "g")).isEmpty();
    assertThat(MatrixEdits.editsOf("x")).isEmpty();
    assertThat(MatrixEdits.stateKey("g")).isEqualTo("g_edits");
  }

  @Test
  void acceptedNamesEveryEditTheRequestCarriedOrOnlyThoseGiven() {
    var state = new LinkedHashMap<String, Object>();
    state.put("g_edits", Map.of("r", Map.of("c1", 5)));
    state.put("g_edits_rate", Map.of("r", Map.of("c9", "7.50")));
    state.put("g_edits_empty", Map.of());
    state.put("g_selection", List.of());
    state.put("other_edits", Map.of("r", Map.of("c1", "1")));
    var all =
        MatrixEdits.accepted(fake(RunActionRqDto.builder().componentState(state).build()), "g");
    assertThat(all.type()).isEqualTo(UICommandType.MatrixEditsAccepted);
    var expected =
        Map.of(
            "edits",
            Map.of(
                "g_edits", Map.of("r", Map.of("c1", "5")),
                "g_edits_rate", Map.of("r", Map.of("c9", "7.50"))));
    assertThat(all.data()).isEqualTo(expected);
    // sent by a form through the page that has it
    var byInitiator =
        fake(RunActionRqDto.builder().parameters(Map.of("initiatorState", state)).build());
    assertThat(MatrixEdits.accepted(byInitiator, "g").data()).isEqualTo(expected);
    assertThat(MatrixEdits.accepted(null, "g").data()).isEqualTo(Map.of("edits", Map.of()));

    var one = List.of(new MatrixEdits.Edit("r", "c1", "5"));
    assertThat(MatrixEdits.accepted("g", "rate", one).data())
        .isEqualTo(Map.of("edits", Map.of("g_edits_rate", Map.of("r", Map.of("c1", "5")))));
    assertThat(MatrixEdits.accepted("g", null, one).data())
        .isEqualTo(Map.of("edits", Map.of("g_edits", Map.of("r", Map.of("c1", "5")))));
  }
}
