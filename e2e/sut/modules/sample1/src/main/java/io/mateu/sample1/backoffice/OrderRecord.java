package io.mateu.sample1.backoffice;

import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Message;
import java.util.ArrayList;
import java.util.List;

/**
 * The detail page of design/backoffice-components.md §4 (tests/shared/bulk-bar.spec.ts, UX task
 * "confirm two lines"): a DENSE read-only header — four property cells per row, label above value
 * — over the order's lines, whose {@code @Button(forGrid = "lines")} methods form the grid's BULK
 * BAR, shown only while lines are selected: "2 selected · Confirm · Cancel · More ▾ · Clear".
 */
@Title("Order A-1001")
public class OrderRecord {

  @Section(value = "Order", dense = true)
  public String number = "A-1001";

  public String customer = "Northwind Traders";
  public String status = "Open";
  public String currency = "EUR";
  public String warehouse = "Madrid";
  public String salesRep = "Ana García";
  public String placed = "2026-12-01";
  public String total = "1,240.00";

  @Section("Lines")
  @ReadOnly
  public List<OrderLine> lines =
      new ArrayList<>(
          List.of(
              new OrderLine("L1", "Desk", 2),
              new OrderLine("L2", "Chair", 4),
              new OrderLine("L3", "Lamp", 1),
              new OrderLine("L4", "Shelf", 3)));

  @Toolbar
  public Message print() {
    return new Message("Order printed");
  }

  @Button(forGrid = "lines", order = 1, selection = ActionSelection.MANY)
  public Message confirmLines(List<OrderLine> picked) {
    return new Message("Confirmed " + String.join(", ", picked.stream().map(OrderLine::getSku).toList()));
  }

  @Button(
      forGrid = "lines",
      order = 2,
      selection = ActionSelection.MANY,
      confirm = "Cancel ${selectionCount} lines?")
  public Message cancelLines(List<OrderLine> picked) {
    return new Message("Cancelled " + picked.size() + " lines");
  }

  @Button(forGrid = "lines", group = "More", order = 3, selection = ActionSelection.ONE)
  public Message splitLine(List<OrderLine> picked) {
    return new Message("Split " + picked.get(0).getSku());
  }

  @Button(forGrid = "lines", group = "More", order = 4, selection = ActionSelection.MANY)
  public Message duplicateLines(List<OrderLine> picked) {
    return new Message("Duplicated " + picked.size() + " lines");
  }
}
