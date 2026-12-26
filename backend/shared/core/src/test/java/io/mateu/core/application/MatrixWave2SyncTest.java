package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.MatrixCellDto;
import io.mateu.dtos.MatrixGridDto;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixEdits;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixSelection;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Wave 2 of the back-office components (design/backoffice-components.md §6, §7, §9): the month ×
 * day strip, the matrix editor and the spreadsheet grid, all as MatrixGrid. The wire carries the
 * new members; selection actions read the selected cells (as cells or dates) and the page's Save
 * reads the batch edits.
 */
class MatrixWave2SyncTest {

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            MatrixConformanceFixtures.InventoryStripPage.class,
            MatrixConformanceFixtures.AllotmentPage.class,
            MatrixConformanceFixtures.RatesSheetPage.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static MatrixGridDto gridAt(String route) {
    var increment = mateu.sync(route);
    var grids =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), MatrixGridDto.class);
    assertThat(grids).hasSize(1);
    return grids.get(0);
  }

  @Test
  void theStripHasAMonthPerRowAndDisablesTheDaysAMonthLacks() {
    var strip =
        MatrixGrid.monthDayStrip(
            "s",
            YearMonth.of(2026, 2),
            YearMonth.of(2026, 3),
            d -> MatrixCell.of(d.getDayOfMonth()));
    assertThat(strip.columns()).hasSize(31);
    assertThat(strip.columns().get(0).id()).isEqualTo("d1");
    var rows = strip.sections().get(0).rows();
    assertThat(rows)
        .extracting(r -> r.id(), r -> r.label())
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("2026-02", "February 2026"),
            org.assertj.core.groups.Tuple.tuple("2026-03", "March 2026"));
    assertThat(rows.get(0).cells().get(27).value()).isEqualTo("28");
    assertThat(rows.get(0).cells().get(28).disabled()).isTrue();
    assertThat(rows.get(1).cells().get(30).disabled()).isFalse();
  }

  @Test
  void theStripCarriesFillMarkTooltipLegendAndSelection() {
    var grid = gridAt("/conformance/matrix-selection");
    assertThat(grid.selection()).isEqualTo("rowRange");
    assertThat(grid.selectionActions())
        .extracting(a -> a.actionId())
        .containsExactly("stopSell", "openSell", "moveToSeason", "moveToSeason");
    assertThat(grid.legend()).extracting(l -> l.kind()).containsExactly("fill", "fill", "mark");
    var may = grid.sections().get(0).rows().get(0).cells();
    assertThat(may.get(0).past()).isTrue();
    assertThat(may.get(9))
        .extracting(MatrixCellDto::tone, MatrixCellDto::tooltip)
        .containsExactly("danger", "Closed");
    assertThat(may.get(19))
        .extracting(MatrixCellDto::mark, MatrixCellDto::tooltip)
        .containsExactly("warning", "On request");
    var june = grid.sections().get(0).rows().get(1).cells();
    assertThat(june.get(0).icon()).isEqualTo("star");
    assertThat(june.get(30).disabled()).isTrue();
  }

  @Test
  void aSelectionActionReadsTheSelectedDays() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/conformance/matrix-selection")
                .actionId("stopSell")
                .serverSideType(MatrixConformanceFixtures.InventoryStripPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(Map.of())
                .parameters(
                    Map.of(
                        "_selection",
                        List.of(
                            Map.of("rowId", "2026-05", "columnIds", List.of("d30", "d31")),
                            Map.of("rowId", "2026-06", "columnIds", List.of("d1", "d31")))))
                .build());
    // 31 June does not exist: left out
    assertThat(increment.messages())
        .extracting(MessageDto::text)
        .containsExactly("Stop sell: 3 days, 2026-05-30 to 2026-06-01");
  }

  @Test
  void theSelectionIsAlsoReadFromThePageState() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/conformance/matrix-selection")
                .actionId("openSell")
                .serverSideType(MatrixConformanceFixtures.InventoryStripPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(
                    Map.of(
                        MatrixSelection.stateKey("inventory"),
                        List.of(Map.of("rowId", "2026-05", "columnIds", List.of("d5", "d6")))))
                .parameters(Map.of())
                .build());
    assertThat(increment.messages()).extracting(MessageDto::text).containsExactly("Open sell: 2");
  }

  @Test
  void theEditorCarriesSubRowsEditorsToneRulesAndBatchMode() {
    var grid = gridAt("/conformance/matrix-editor");
    assertThat(grid.editMode()).isEqualTo("batch");
    assertThat(grid.selection()).isEqualTo("range");
    assertThat(grid.toneRules())
        .extracting(r -> r.when())
        .containsExactly("value < 0", "value === 0");
    assertThat(grid.columns().get(0).past()).isTrue();
    var section = grid.sections().get(0);
    assertThat(section.header()).isEqualTo("Contract 2026 · net rates");
    var parent = section.rows().get(0);
    assertThat(parent.children())
        .extracting(r -> r.id())
        .containsExactly("dbl-allot", "dbl-release", "dbl-free");
    var allotment = parent.children().get(0);
    assertThat(allotment.editor().type()).isEqualTo("integer");
    assertThat(allotment.editor().min()).isEqualTo(0d);
    assertThat(allotment.cells().get(2).mark()).isEqualTo("info");
    // every sub-row is padded to the columns like a row
    assertThat(parent.children().get(2).cells()).hasSize(4);
  }

  @Test
  void theSaveReadsTheBatchEditsInOrder() {
    var edits = new LinkedHashMap<String, Object>();
    edits.put("dbl-allot", new LinkedHashMap<>(Map.of("2026-05-12", "5")));
    edits.put("dbl-release", new LinkedHashMap<>(Map.of("2026-05-14", "2")));
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/conformance/matrix-editor")
                .actionId("save")
                .serverSideType(MatrixConformanceFixtures.AllotmentPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(Map.of(MatrixEdits.stateKey("allotment"), edits))
                .parameters(Map.of())
                .build());
    assertThat(increment.messages())
        .extracting(MessageDto::text)
        .containsExactly("Saved 2: dbl-allot@2026-05-12=5, dbl-release@2026-05-14=2");
  }

  @Test
  void theSpreadsheetCarriesAttributesFilterAndAddColumn() {
    var grid = gridAt("/conformance/matrix-spreadsheet");
    assertThat(grid.rowFilter()).isTrue();
    assertThat(grid.addColumnActionId()).isEqualTo("addRatePlan");
    assertThat(grid.addColumnLabel()).isEqualTo("Add rate plan");
    assertThat(grid.attributeColumns()).extracting(c -> c.id()).containsExactly("code", "board");
    assertThat(grid.columns().get(0).editor().type()).isEqualTo("number");
    assertThat(grid.sections().get(0).rows().get(1).attributes())
        .containsExactly(Map.entry("code", "DBL"), Map.entry("board", "HB"));
  }

  @Test
  void helpersAreForgivingWithForeignShapes() {
    assertThat(MatrixSelection.cellsOf("nope")).isEmpty();
    assertThat(MatrixSelection.cellsOf(List.of(Map.of("rowId", "r")))).isEmpty();
    assertThat(MatrixEdits.editsOf(Map.of("r", "x"))).isEmpty();
    assertThat(MatrixSelection.dates(null, "x")).isEmpty();
    assertThat(LocalDate.of(2026, 5, 1)).isNotNull();
  }
}
