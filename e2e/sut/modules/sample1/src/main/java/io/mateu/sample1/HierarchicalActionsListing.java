package io.mateu.sample1;

import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.util.List;

/**
 * Hierarchical actions on a listing (design/backoffice-components.md §B): toolbar items enabled by
 * the SELECTION — one row exactly, at least one row, none — each with the reason it is disabled,
 * and a confirmation that counts the rows; and a per-row actions MENU with a submenu, a section, a
 * separator and an item disabled for one row with its reason.
 */
@UI("/hierarchical-actions-listing")
@Title("Hierarchical actions listing")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
public class HierarchicalActionsListing implements Listing<HierarchicalActionsListing.Row> {

  public record Row(String id, String name, String status, ColumnActionGroup actions) {}

  private static Row row(String id, String name, String status) {
    var closed = "CLOSED".equals(status);
    return new Row(
        id,
        name,
        status,
        new ColumnActionGroup(
            new ColumnAction[] {
              new ColumnAction(
                  "approveRow",
                  "Approve",
                  "",
                  closed,
                  closed ? "A closed order cannot be approved" : null,
                  null,
                  null,
                  false,
                  null),
              ColumnAction.submenu(
                  "Print",
                  new ColumnAction("printRowLabel", "Label"),
                  new ColumnAction("printRowNote", "Delivery note")),
              new ColumnAction(
                  "exportRowCsv", "CSV", "", false, null, null, "Export", false, null),
              new ColumnAction(
                  "deleteRow",
                  "Delete",
                  "",
                  false,
                  null,
                  "Delete order " + id + "?",
                  null,
                  true,
                  null)
            }));
  }

  static final List<Row> ROWS =
      List.of(
          row("O-001", "Order one", "OPEN"),
          row("O-002", "Order two", "OPEN"),
          row("O-003", "Order three", "CLOSED"));

  @Override
  public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
    return new ListingData<>(new Page<>("", ROWS.size(), 0, ROWS.size(), ROWS));
  }

  @Override
  public boolean selectionEnabled() {
    return true;
  }

  // reflection does not keep declaration order: without `order` the header's primary (the first
  // button) was Open on one JVM and Archive on another
  @Toolbar(order = 1)
  @ListToolbarButton(selection = ActionSelection.ONE)
  @Label("Open")
  public Message openSelected(List<Row> selection) {
    return new Message("open " + selection.get(0).id());
  }

  @Toolbar(order = 2)
  @ListToolbarButton(selection = ActionSelection.MANY, confirm = "Archive ${selectionCount} orders?")
  @Label("Archive")
  public Message archiveSelected(List<Row> selection) {
    return new Message(selection.size() + " archived");
  }

  @Toolbar(order = 3)
  @ListToolbarButton(rowsSelectedRequired = false, selection = ActionSelection.NONE)
  @Label("Import")
  public Message importOrders() {
    return new Message("import");
  }

  public Message approveRow(Row row) {
    return new Message("approveRow " + row.id());
  }

  public Message printRowLabel(Row row) {
    return new Message("printRowLabel " + row.id());
  }

  public Message printRowNote(Row row) {
    return new Message("printRowNote " + row.id());
  }

  public Message exportRowCsv(Row row) {
    return new Message("exportRowCsv " + row.id());
  }

  public Message deleteRow(Row row) {
    return new Message("deleteRow " + row.id());
  }
}
