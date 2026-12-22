package io.mateu.sample1;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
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
import java.util.List;
import java.util.Map;

/**
 * The row action panel (3.4): each order's "Actions…" opens everything you can do with it, in
 * columns by category, each with its count of related records — built for THAT row when it is
 * opened, never for every row of the search. Its "Notes" row action carries a count too.
 */
@UI("/row-action-panel")
@Title("Orders")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class RowActionPanelOrders implements Listing<RowActionPanelOrders.Row> {

  public record Row(String id, String customer, String status, ColumnActionGroup actions) {}

  /** Related records per order: what the panel counts when it is opened. */
  record Related(int notes, int payments, int documents, int returns) {}

  static final Map<String, Related> RELATED =
      Map.of(
          "O-1001", new Related(3, 12, 0, 1),
          "O-1002", new Related(0, 1, 2, 0),
          "O-1003", new Related(30, 0, 0, 0));

  private static Row row(String id, String customer, String status) {
    return new Row(
        id,
        customer,
        status,
        new ColumnActionGroup(
            new ColumnAction[] {
              new ColumnAction("actionsFor", "Actions…"),
              new ColumnAction("notes", "Notes").withCount(RELATED.get(id).notes())
            }));
  }

  static final List<Row> ROWS =
      List.of(
          row("O-1001", "Ada Lovelace", "OPEN"),
          row("O-1002", "Grace Hopper", "SHIPPED"),
          row("O-1003", "Alan Turing", "CANCELLED"));

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
  }

  /** The row's panel: its counts are read here, for this order only. */
  public ActionPanel actionsFor(Row row) {
    var related = RELATED.get(row.id());
    var open = "OPEN".equals(row.status());
    return ActionPanel.builder()
        .label("Order " + row.id())
        .hideUnpopulatedToggle(true)
        .categories(
            List.of(
                new ActionPanelCategory(
                    "Modify",
                    List.of(
                        ActionPanelItem.builder()
                            .label("Change address")
                            .actionId("changeAddress")
                            .disabled(!open)
                            .build(),
                        new ActionPanelItem("Cancel order", "cancelOrder"))),
                new ActionPanelCategory(
                    "Create", List.of(new ActionPanelItem("Return", "createReturn"))),
                new ActionPanelCategory(
                    "View",
                    List.of(
                        item("Notes", "notes", related.notes()),
                        item("Payments", "payments", related.payments()),
                        item("Documents", "documents", related.documents()),
                        item("Returns", "returns", related.returns()))),
                new ActionPanelCategory(
                    "Go to", List.of(new ActionPanelItem("Customer", "customer")))))
        .build();
  }

  private static ActionPanelItem item(String label, String actionId, int count) {
    return ActionPanelItem.builder().label(label).actionId(actionId).count(count).build();
  }

  public Message notes(Row row) {
    return new Message(RELATED.get(row.id()).notes() + " notes on order " + row.id());
  }

  public Message payments(Row row) {
    return new Message(RELATED.get(row.id()).payments() + " payments on order " + row.id());
  }

  public Message documents(Row row) {
    return new Message("Documents of order " + row.id());
  }

  public Message returns(Row row) {
    return new Message("Returns of order " + row.id());
  }

  public Message changeAddress(Row row) {
    return new Message("Address of order " + row.id() + " changed");
  }

  public Message cancelOrder(Row row) {
    return new Message("Order " + row.id() + " cancelled");
  }

  public Message createReturn(Row row) {
    return new Message("Return created for order " + row.id());
  }

  public Message customer(Row row) {
    return new Message("Customer " + row.customer());
  }
}
