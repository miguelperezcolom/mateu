package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;

/**
 * A record page with its related records IN the page: the same {@code ActionPanel}, drawn {@code
 * inline} as a link cloud. Populated links (a {@code count}) come first and bold with their count,
 * empty ones dimmed; "Hide empty" hides them. A link runs its action like any button — here
 * "Notes" and "Payments" open their records in a drawer over the page.
 */
@UI("/order-links")
@Title("Order 1042")
public class OrderLinks implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest httpRequest) {
    return new VerticalLayout(
        new Text("Order 1042 · Northwind Traders · 3 lines · 1,284.00 EUR"),
        ActionPanel.builder()
            .id("related")
            .label("Related")
            .inline(true)
            .columns(3)
            .hideUnpopulatedToggle(true)
            .categories(
                List.of(
                    new ActionPanelCategory(
                        "Activity",
                        List.of(
                            item("Notes", "notes", 3),
                            item("Changes", "changes", 5),
                            item("Tasks", "tasks", null))),
                    new ActionPanelCategory(
                        "Billing",
                        List.of(
                            item("Payments", "payments", 12),
                            item("Invoices", "invoices", 2),
                            item("Refunds", "refunds", null))),
                    new ActionPanelCategory(
                        "Shipping",
                        List.of(
                            item("Shipments", "shipments", 1),
                            item("Returns", "returns", null),
                            item("Documents", "documents", null)))))
            .build());
  }

  static ActionPanelItem item(String label, String actionId, Integer count) {
    return ActionPanelItem.builder()
        .label(label)
        .actionId(actionId)
        .parameters(Map.of("order", "1042"))
        .count(count)
        .build();
  }

  public Drawer notes(HttpRequest httpRequest) {
    return Drawer.builder()
        .headerTitle("Notes · order 1042")
        .content(new Text("3 notes: call before delivery; gift wrap; invoice to head office."))
        .build();
  }

  public Drawer payments(HttpRequest httpRequest) {
    return Drawer.builder()
        .headerTitle("Payments · order 1042")
        .content(new Text("12 payments, 1,284.00 EUR in total."))
        .build();
  }

  public Message changes(HttpRequest httpRequest) {
    return new Message("5 changes since the order was placed.");
  }

  public Message tasks(HttpRequest httpRequest) {
    return new Message("No tasks yet.");
  }

  public Message invoices(HttpRequest httpRequest) {
    return new Message("2 invoices.");
  }

  public Message refunds(HttpRequest httpRequest) {
    return new Message("No refunds.");
  }

  public Message shipments(HttpRequest httpRequest) {
    return new Message("1 shipment, delivered.");
  }

  public Message returns(HttpRequest httpRequest) {
    return new Message("No returns.");
  }

  public Message documents(HttpRequest httpRequest) {
    return new Message("No documents attached.");
  }
}
