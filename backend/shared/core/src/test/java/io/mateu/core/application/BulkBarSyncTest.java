package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.FormLayoutDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Message;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Detail page with a dense header and a child grid's bulk bar (design/backoffice-components.md §4):
 * {@code @Section(dense = true)} lays its fields out as read-only property cells in four columns;
 * {@code @Button(forGrid)} methods leave the page's button row for the grid's {@code bulkActions},
 * run without validation on the grid's selected rows, and the server re-checks their selection rule
 * against THAT grid's selection.
 */
class BulkBarSyncTest {

  public static class Line {
    public String sku = "";
    public int quantity;

    public Line() {}

    public Line(String sku, int quantity) {
      this.sku = sku;
      this.quantity = quantity;
    }
  }

  @UI("/bulk-bar-test")
  public static class InvoicePage {
    @Section(value = "Invoice", dense = true)
    public String number = "F-1";

    public String customer = "Northwind";
    public String status = "OPEN";

    @jakarta.validation.constraints.NotEmpty public String reference = "";

    public String currency = "EUR";

    @Section("Lines")
    @ReadOnly
    public List<Line> lines = new ArrayList<>(List.of(new Line("A", 1), new Line("B", 2)));

    @Section(value = "Totals", dense = true, columns = 2)
    public String total = "100";

    public String tax = "21";

    @Button(forGrid = "lines", order = 1, selection = ActionSelection.MANY)
    public Message confirm(List<Line> picked) {
      return Message.success("confirmed " + picked.stream().map(l -> l.sku).toList());
    }

    @Button(forGrid = "lines", group = "More", order = 2, selection = ActionSelection.ONE)
    public Message split(List<Line> picked) {
      return Message.success("split " + picked.get(0).sku);
    }

    @Button
    public Message print() {
      return Message.success("printed");
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(InvoicePage.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static FormFieldDto field(UIIncrementDto increment, String id) {
    return WireWalk.all(increment, FormFieldDto.class).stream()
        .filter(f -> id.equals(f.fieldId()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("no field " + id));
  }

  @Test
  void aDenseSectionIsAFourColumnGridOfPropertyCells() {
    var increment = mateu.sync("/bulk-bar-test");
    var number = field(increment, "number");
    assertThat(number.propertyCell()).isTrue();
    assertThat(number.readOnly()).isTrue();
    assertThat(field(increment, "currency").propertyCell()).isTrue();
    var layouts = WireWalk.all(increment, FormLayoutDto.class);
    assertThat(layouts).extracting(FormLayoutDto::maxColumns).contains(4, 2);
    assertThat(layouts).allSatisfy(l -> assertThat(l.labelsAside()).isFalse());
    // the grid is not a cell, and an undeclared-dense section keeps its fields as they are
    assertThat(field(increment, "lines").propertyCell()).isFalse();
    assertThat(field(increment, "total").propertyCell()).isTrue();
  }

  @Test
  void forGridButtonsAreTheGridsBulkBarNotThePageButtons() {
    var increment = mateu.sync("/bulk-bar-test");
    var bulk = field(increment, "lines").bulkActions();
    assertThat(bulk).extracting(ButtonDto::label).containsExactly("Confirm", "More");
    assertThat(bulk.get(0).actionId()).isEqualTo("confirm");
    assertThat(bulk.get(0).enabledWhen()).isEqualTo("selectionCount >= 1");
    assertThat(bulk.get(0).rowsSelectedRequired()).isTrue();
    assertThat(bulk.get(1).children()).extracting(ButtonDto::actionId).containsExactly("split");
    // the page's own button row keeps only the page buttons
    var pageButtons =
        WireWalk.all(increment, ButtonDto.class).stream()
            .filter(b -> b.label() != null)
            .map(ButtonDto::label)
            .toList();
    assertThat(pageButtons).contains("Print");
    assertThat(
            WireWalk.all(increment, FormFieldDto.class).stream()
                .filter(f -> f.bulkActions() != null)
                .map(FormFieldDto::fieldId))
        .containsExactly("lines");
  }

  private static UIIncrementDto run(String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/bulk-bar-test")
            .consumedRoute("/bulk-bar-test")
            .actionId(actionId)
            .serverSideType(InvoicePage.class.getName())
            .componentState(state)
            .build());
  }

  private static List<String> texts(UIIncrementDto increment) {
    return increment.messages().stream().map(m -> m.text()).toList();
  }

  @Test
  void aBulkActionGetsTheGridsSelectionWithoutValidatingTheRecord() {
    // reference is @NotEmpty and empty: a page button would be refused, a bulk action is not
    var ran =
        run(
            "confirm",
            Map.of(
                "lines_selected_items",
                List.of(Map.of("sku", "A", "quantity", 1), Map.of("sku", "B", "quantity", 2))));
    assertThat(texts(ran)).containsExactly("confirmed [A, B]");
  }

  @Test
  void theServerReChecksTheRuleAgainstTheGridsOwnSelection() {
    var refused =
        run(
            "split",
            Map.of(
                "lines_selected_items",
                List.of(Map.of("sku", "A", "quantity", 1), Map.of("sku", "B", "quantity", 2)),
                // another listing's single row must not satisfy the grid's rule
                "crud_selected_items",
                List.of(Map.of("sku", "Z"))));
    assertThat(texts(refused)).containsExactly("Select one row");
    var ran = run("split", Map.of("lines_selected_items", List.of(Map.of("sku", "B"))));
    assertThat(texts(ran)).containsExactly("split B");
  }
}
