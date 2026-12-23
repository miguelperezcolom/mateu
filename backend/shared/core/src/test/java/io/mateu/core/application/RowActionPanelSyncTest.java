package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.JsonSerializer;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionPanelDto;
import io.mateu.dtos.ActionPanelItemDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIFragmentActionDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The row action panel (3.4): a row action ({@code ColumnAction}) whose method answers with an
 * {@link ActionPanel} opens it over the listing, built for THAT row when it is overlay (its counts
 * cost queries: never one per row of the search), and each of its actions runs as a row action of
 * the same row. A plain row action carries a count too ("Notes 3").
 */
class RowActionPanelSyncTest {

  static final AtomicInteger PANELS_BUILT = new AtomicInteger();
  static final AtomicInteger REFUNDS = new AtomicInteger();

  public record Row(String id, String customer, ColumnActionGroup actions) {}

  static final List<Row> ROWS =
      List.of(
          new Row(
              "O-1001",
              "Ada",
              new ColumnActionGroup(
                  new ColumnAction[] {
                    new ColumnAction("actionsFor", "Actions…"),
                    new ColumnAction("notes", "Notes").withCount(3),
                    new ColumnAction("payments", "Payments"),
                    new ColumnAction("relatedTo", "Related")
                  })));

  static ActionPanel panelFor(Row row) {
    PANELS_BUILT.incrementAndGet();
    return ActionPanel.builder()
        .label("Order " + row.id())
        .hideUnpopulatedToggle(true)
        .categories(
            List.of(
                new ActionPanelCategory(
                    "View",
                    List.of(
                        ActionPanelItem.builder().label("Notes").actionId("notes").count(3).build(),
                        ActionPanelItem.builder()
                            .label("Payments")
                            .actionId("payments")
                            .parameters(Map.of("kind", "card"))
                            .count(0)
                            .build()))))
        .build();
  }

  /** A plain routed listing: its row actions go through the listing's row runner. */
  @UI("/row-panel-orders")
  public static class Orders implements Listing<Row> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
    }

    public ActionPanel actionsFor(Row row) {
      return panelFor(row);
    }

    public ActionPanel relatedTo(Row row) {
      return ActionPanel.builder()
          .inline(true)
          .categories(
              List.of(
                  new ActionPanelCategory(
                      "View",
                      List.of(
                          ActionPanelItem.builder()
                              .label("Notes")
                              .actionId("notes")
                              .parameters(Map.of("_clickedRow", Map.of("id", "O-9")))
                              .build(),
                          new ActionPanelItem("Refund", "refund")))))
          .build();
    }

    @io.mateu.uidl.annotations.EyesOnly(roles = "boss")
    public Message refund(Row row) {
      REFUNDS.incrementAndGet();
      return new Message("Refunded " + row.id());
    }

    public Message notes(Row row) {
      return new Message("Notes of " + row.id());
    }

    public Message payments(Row row, HttpRequest httpRequest) {
      return new Message(
          "Payments of "
              + row.id()
              + " ("
              + httpRequest.runActionRq().parameters().get("kind")
              + ")");
    }
  }

  /** A navigable listing: bridged to the CRUD mediator, whose own handler runs row actions. */
  @UI("/row-panel-navigable-orders")
  public static class NavigableOrders implements Listing<Row>, Navigable<Row, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
    }

    @Override
    public Row view(String id, HttpRequest httpRequest) {
      return ROWS.get(0);
    }

    public ActionPanel actionsFor(Row row) {
      return panelFor(row);
    }

    public Message notes(Row row) {
      return new Message("Notes of " + row.id());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Orders.class, NavigableOrders.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(Class<?> type, String actionId, Map<String, Object> params) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/")
            .consumedRoute("")
            .serverSideType(type.getName())
            .actionId(actionId)
            .componentState(Map.of())
            .parameters(params)
            .initiatorComponentId("c1")
            .build());
  }

  private static final Map<String, Object> CLICKED =
      Map.of("_clickedRow", Map.of("id", "O-1001", "customer", "Ada"));

  @Test
  void aRowActionCarriesItsCountAndTheSearchBuildsNoPanel() {
    PANELS_BUILT.set(0);
    var json = JsonSerializer.toJson(run(Orders.class, "search", Map.of())).replaceAll("\\s", "");
    assertThat(json).contains("\"methodNameInCrud\":\"notes\"").contains("\"count\":3");
    assertThat(json).contains("\"populated\":true");
    assertThat(PANELS_BUILT.get()).as("no panel is built while searching").isZero();
  }

  @Test
  void theRowActionOpensThePanelBoundToItsRow() {
    run(Orders.class, "search", Map.of());
    PANELS_BUILT.set(0);
    var increment = run(Orders.class, "action-on-row-actionsFor", CLICKED);
    assertThat(PANELS_BUILT.get()).isEqualTo(1);
    var fragment = increment.fragments().get(0);
    assertThat(fragment.action())
        .as("an overlay over the listing")
        .isEqualTo(UIFragmentActionDto.Add);
    var panel = (ActionPanelDto) ((ClientSideComponentDto) fragment.component()).metadata();
    assertThat(panel.overlay()).isTrue();
    assertThat(panel.label()).isEqualTo("Order O-1001");
    var notes = panel.categories().get(0).actions().get(0);
    assertThat(notes.actionId()).isEqualTo("action-on-row-notes");
    assertThat(notes.parameters()).containsEntry("_clickedRow", CLICKED.get("_clickedRow"));
    assertThat(notes.populated()).isTrue();
    var payments = panel.categories().get(0).actions().get(1);
    assertThat(payments.parameters()).containsEntry("kind", "card");
    assertThat(payments.populated()).isFalse();
  }

  @Test
  void anActionOfThePanelRunsOnTheRow() {
    run(Orders.class, "search", Map.of());
    var panel =
        (ActionPanelDto)
            ((ClientSideComponentDto)
                    run(Orders.class, "action-on-row-actionsFor", CLICKED)
                        .fragments()
                        .get(0)
                        .component())
                .metadata();
    ActionPanelItemDto payments = panel.categories().get(0).actions().get(1);
    var increment = run(Orders.class, payments.actionId(), payments.parameters());
    assertThat(increment.messages())
        .extracting(m -> m.text())
        .contains("Payments of O-1001 (card)");
  }

  @Test
  void aNavigableListingOpensThePanelToo() {
    run(NavigableOrders.class, "search", Map.of());
    var increment = run(NavigableOrders.class, "action-on-row-actionsFor", CLICKED);
    var fragment = increment.fragments().get(0);
    assertThat(fragment.action()).isEqualTo(UIFragmentActionDto.Add);
    var panel = (ActionPanelDto) ((ClientSideComponentDto) fragment.component()).metadata();
    assertThat(panel.overlay()).isTrue();
    var notes = panel.categories().get(0).actions().get(0);
    var answer = run(NavigableOrders.class, notes.actionId(), notes.parameters());
    assertThat(answer.messages()).extracting(m -> m.text()).contains("Notes of O-1001");
  }

  @Test
  void oneDeclaredInlineOpensAsALayerAndItsItemsCannotNameAnotherRow() {
    run(Orders.class, "search", Map.of());
    var fragment = run(Orders.class, "action-on-row-relatedTo", CLICKED).fragments().get(0);
    var panel = (ActionPanelDto) ((ClientSideComponentDto) fragment.component()).metadata();
    assertThat(panel.overlay()).isTrue();
    assertThat(panel.inline()).isFalse();
    assertThat(panel.label()).isEqualTo("I want to…");
    assertThat(panel.categories().get(0).actions().get(0).parameters())
        .containsEntry("_clickedRow", CLICKED.get("_clickedRow"));
  }

  @Test
  void anItemTheCallerMayNotRunIsRefusedHoweverItIsAskedFor() {
    run(Orders.class, "search", Map.of());
    run(Orders.class, "action-on-row-relatedTo", CLICKED); // the panel offered it
    REFUNDS.set(0);
    for (var actionId : List.of("action-on-row-refund", "refund")) {
      try {
        run(Orders.class, actionId, CLICKED);
      } catch (RuntimeException refused) {
        // refused by throwing, or with a message: never run
      }
      assertThat(REFUNDS.get()).as(actionId).isZero();
    }
  }
}
