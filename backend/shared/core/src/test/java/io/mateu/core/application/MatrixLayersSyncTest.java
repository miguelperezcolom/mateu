package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.MatrixGridDto;
import io.mateu.dtos.MatrixLayerDto;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixEdits;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Matrix grid layers and date-window paging (3.4): the wire carries the layers and each cell's
 * values, a layer's batch edits are read under their own state key, and the window action reads its
 * direction and start.
 */
class MatrixLayersSyncTest {

  /** A save as the guide writes it: the page again, what it stored, and a message. */
  @UI("/saved-stock")
  public static class SavedStockPage extends MatrixConformanceFixtures.StockLayersPage {
    @Action
    public Object store(HttpRequest httpRequest) {
      return List.of(this, MatrixEdits.accepted(httpRequest, "stock"), Message.success("Saved"));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(MatrixConformanceFixtures.StockLayersPage.class, SavedStockPage.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static MatrixGridDto grid() {
    var increment = mateu.sync("/conformance/matrix-layers");
    var grids =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), MatrixGridDto.class);
    assertThat(grids).hasSize(1);
    return grids.get(0);
  }

  private static List<String> messages(
      String actionId, Map<String, Object> state, Map<String, Object> parameters) {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/conformance/matrix-layers")
                .actionId(actionId)
                .serverSideType(MatrixConformanceFixtures.StockLayersPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(state)
                .parameters(parameters)
                .build());
    return increment.messages().stream().map(MessageDto::text).toList();
  }

  @Test
  void theGridCarriesItsLayersAndWindow() {
    var grid = grid();
    assertThat(grid.layers())
        .extracting(MatrixLayerDto::id, MatrixLayerDto::editable, MatrixLayerDto::hidden)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("allotment", true, false),
            org.assertj.core.groups.Tuple.tuple("sold", false, false),
            org.assertj.core.groups.Tuple.tuple("available", false, true),
            org.assertj.core.groups.Tuple.tuple("rate", true, true));
    assertThat(grid.layers().get(0).editor().type()).isEqualTo("integer");
    assertThat(grid.windowActionId()).isEqualTo("moveWindow");
    assertThat(grid.windowStart()).isEqualTo("2026-05-11");
    assertThat(grid.windowLabel()).isEqualTo("11–13 May 2026");
    var dbl = grid.sections().get(0).rows().get(0).cells().get(0);
    assertThat(dbl.values())
        .containsExactly(
            Map.entry("allotment", "10"),
            Map.entry("sold", "6"),
            Map.entry("available", "4"),
            Map.entry("rate", "120.00"));
    // a plain value stays the first layer's
    var sgl = grid.sections().get(0).rows().get(1).cells().get(0);
    assertThat(sgl.value()).isEqualTo("4");
    assertThat(sgl.values()).doesNotContainKey("allotment");
  }

  @Test
  void aCellWithoutLayersCarriesNoValues() {
    assertThat(MatrixCell.of(3).values()).isNull();
    assertThat(MatrixCell.ofLayers(null).values()).isEmpty();
  }

  @Test
  void eachLayerIsSavedFromItsOwnStateKey() {
    var allotment = new LinkedHashMap<String, Object>();
    allotment.put("dbl", Map.of("2026-05-12", "12"));
    var state = new LinkedHashMap<String, Object>();
    state.put(MatrixEdits.stateKey("stock", "allotment"), allotment);
    state.put("stock_edits_rate", Map.of("dbl", Map.of("2026-05-13", "140.50")));
    assertThat(messages("save", state, Map.of()))
        .containsExactly("Saved allotment: dbl@2026-05-12=12; rate: dbl@2026-05-13=140.50");
    assertThat(MatrixEdits.stateKey("stock", null)).isEqualTo("stock_edits");
    assertThat(MatrixEdits.stateKey("stock", "sold")).isEqualTo("stock_edits_sold");
  }

  @Test
  void aSaveSaysWhichEditsItStored() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/saved-stock")
                .actionId("store")
                .serverSideType(SavedStockPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(
                    Map.of("stock_edits_rate", Map.of("dbl", Map.of("2026-05-20", "140.50"))))
                .parameters(Map.of())
                .build());
    assertThat(increment.fragments()).hasSize(1);
    assertThat(increment.messages()).extracting(MessageDto::text).containsExactly("Saved");
    assertThat(increment.commands())
        .filteredOn(c -> c.type() == UICommandTypeDto.MatrixEditsAccepted)
        .singleElement()
        .extracting(UICommandDto::data)
        .isEqualTo(
            Map.of(
                "edits",
                Map.of("stock_edits_rate", Map.of("dbl", Map.of("2026-05-20", "140.50")))));
  }

  @Test
  void theWindowActionReadsItsDirectionAndStart() {
    assertThat(
            messages(
                "moveWindow",
                Map.of(),
                Map.of("_direction", "previous", "_windowStart", "2026-05-11")))
        .containsExactly("Window -1 from 2026-05-11");
    assertThat(messages("moveWindow", Map.of(), Map.of())).containsExactly("Window 0 from null");
  }
}
