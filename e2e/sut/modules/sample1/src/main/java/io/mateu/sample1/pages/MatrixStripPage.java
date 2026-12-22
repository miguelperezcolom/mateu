package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.MatrixCell;
import io.mateu.uidl.data.MatrixGrid;
import io.mateu.uidl.data.MatrixLegendItem;
import io.mateu.uidl.data.MatrixSelection;
import io.mateu.uidl.data.MatrixSelectionAction;
import io.mateu.uidl.fluent.ConfirmationTexts;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.Form;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;

/**
 * A month × day strip (wave 2, §6): days closed (fill), on request (mark), past days, a legend and
 * bulk actions over a selected date range. Fixed dates — e2e/tests/shared/month-day-strip.spec.ts
 * and the UX task "stop-sell 10–14 May" select days and read the echoed message.
 */
@UI("/matrix-strip")
@Title("Inventory")
public class MatrixStripPage implements ComponentTreeSupplier {

  static MatrixCell cellOf(LocalDate day) {
    var cell = MatrixCell.builder().value("");
    if (day.isBefore(LocalDate.of(2026, 5, 4))) {
      return cell.past(true).build();
    }
    var weekend =
        day.getDayOfWeek() == DayOfWeek.SATURDAY || day.getDayOfWeek() == DayOfWeek.SUNDAY;
    if (!day.isBefore(LocalDate.of(2026, 5, 25)) && !day.isAfter(LocalDate.of(2026, 5, 27))) {
      cell.tone("danger").tooltip("Closed");
    } else if (weekend) {
      cell.tone("neutral");
    }
    if (day.equals(LocalDate.of(2026, 5, 20))) {
      cell.mark("warning").tooltip("On request");
    }
    if (day.equals(LocalDate.of(2026, 6, 1))) {
      cell.icon("star").tooltip("Trade fair");
    }
    return cell.build();
  }

  @Override
  public String style() {
    return null;
  }

  @Override
  public Component component(HttpRequest httpRequest) {
    return Form.builder()
        .title("Inventory")
        .content(
            List.of(
                MatrixGrid.monthDayStrip(
                        "inventory",
                        YearMonth.of(2026, 5),
                        YearMonth.of(2026, 7),
                        MatrixStripPage::cellOf)
                    .toBuilder()
                    .rowHeaderLabel("Month")
                    .legend(
                        List.of(
                            MatrixLegendItem.fill("Closed", "danger"),
                            MatrixLegendItem.fill("Weekend", "neutral"),
                            MatrixLegendItem.mark("On request", "warning")))
                    .selectionActions(
                        List.of(
                            MatrixSelectionAction.builder()
                                .actionId("stopSell")
                                .label("Stop sell")
                                .icon("lock")
                                .confirmation(
                                    ConfirmationTexts.builder()
                                        .message("Close sales on {count} days?")
                                        .build())
                                .build(),
                            new MatrixSelectionAction("openSell", "Open sell"),
                            // one method, one entry per season: a "Season" menu
                            MatrixSelectionAction.builder()
                                .actionId("moveToSeason")
                                .label("High season")
                                .parameters(Map.of("season", "high"))
                                .group("Season")
                                .build(),
                            MatrixSelectionAction.builder()
                                .actionId("moveToSeason")
                                .label("Low season")
                                .parameters(Map.of("season", "low"))
                                .group("Season")
                                .build()))
                    .build()))
        .build();
  }

  public Message stopSell(HttpRequest httpRequest) {
    var days = MatrixSelection.dates(httpRequest, "inventory");
    if (days.isEmpty()) {
      return new Message("Nothing selected");
    }
    return new Message(
        "Stop sell: " + days.size() + " days, " + days.get(0) + " to " + days.getLast());
  }

  public Message moveToSeason(HttpRequest httpRequest) {
    return new Message(
        "Season "
            + MatrixSelection.parameter(httpRequest, "season")
            + ": "
            + MatrixSelection.dates(httpRequest, "inventory").size()
            + " days");
  }

  public Message openSell(HttpRequest httpRequest) {
    return new Message("Open sell: " + MatrixSelection.dates(httpRequest, "inventory").size() + " days");
  }
}
