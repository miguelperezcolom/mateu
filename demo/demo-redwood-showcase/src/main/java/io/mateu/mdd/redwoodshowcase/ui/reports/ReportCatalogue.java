package io.mateu.mdd.redwoodshowcase.ui.reports;

import io.mateu.core.infra.declarative.orchestrators.smartsearch.SmartSearchPage;
import io.mateu.uidl.annotations.SubscribeTo;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.ModelViewComponent;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The «Report catalogue with scheduling» template: the reports a team can run, found by name and
 * category, each with its format, its schedule and when it last ran; from its row a report is RUN
 * now, SCHEDULED (a dialog: frequency, time, recipients, format) or UNSCHEDULED. Documented in
 * doc/…/ux-patterns/report-catalogue.md; the same screen in YAML is the gallery page
 * tpl-report-catalogue.
 */
@UI("/report-catalogue-demo")
@Title("Reports")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
// the schedule dialog closes with this event: the catalogue searches again to show the new schedule
@SubscribeTo(event = "report-scheduled", action = "search")
public class ReportCatalogue
    extends SmartSearchPage<ReportCatalogue.ReportFilters, ReportCatalogue.ReportRow> {

  public enum Category {
    SALES,
    FINANCE,
    OPERATIONS,
    PEOPLE
  }

  @SuppressWarnings("unused")
  public static class ReportFilters {
    Set<Category> categories;
    Boolean scheduledOnly;
  }

  public record ReportRow(
      String id,
      String report,
      Category category,
      String format,
      String schedule,
      String lastRun,
      ColumnActionGroup actions) {}

  /** A report of the catalogue (static): id, name, category, default format, last run. */
  record Report(String id, String name, Category category, String format, String lastRun) {}

  static final List<Report> REPORTS =
      List.of(
          new Report("R-01", "Sales by region", Category.SALES, "Excel", "Today 07:00"),
          new Report("R-02", "Open quotes ageing", Category.SALES, "PDF", "Yesterday 18:12"),
          new Report("R-03", "Unpaid invoices", Category.FINANCE, "Excel", "Mon 08:00"),
          new Report("R-04", "Cash forecast, 13 weeks", Category.FINANCE, "PDF", "—"),
          new Report("R-05", "Late deliveries", Category.OPERATIONS, "CSV", "Today 06:30"),
          new Report("R-06", "Stock below minimum", Category.OPERATIONS, "Excel", "Today 06:30"),
          new Report("R-07", "Overtime by team", Category.PEOPLE, "PDF", "1 Feb 09:00"));

  /** report id → schedule summary ("Weekly · Mon 07:00 · 3 recipients"); a shared demo store. */
  static final Map<String, String> SCHEDULES =
      new ConcurrentHashMap<>(
          Map.of(
              "R-01", "Daily · 07:00 · 4 recipients",
              "R-03", "Weekly · Mon 08:00 · 2 recipients",
              "R-05", "Daily · 06:30 · 1 recipient",
              "R-06", "Daily · 06:30 · 1 recipient"));

  static ReportRow row(Report r) {
    var schedule = SCHEDULES.getOrDefault(r.id(), "Not scheduled");
    var scheduled = SCHEDULES.containsKey(r.id());
    return new ReportRow(
        r.id(),
        r.name(),
        r.category(),
        r.format(),
        schedule,
        r.lastRun(),
        new ColumnActionGroup(
            new ColumnAction[] {
              new ColumnAction("runNow", "Run now"),
              new ColumnAction("schedule", scheduled ? "Change schedule…" : "Schedule…"),
              ColumnAction.builder()
                  .methodNameInCrud("unschedule")
                  .label("Stop schedule")
                  .disabled(!scheduled)
                  .disabledReason(scheduled ? null : "Not scheduled")
                  .confirm("Stop sending ${row.report} on a schedule?")
                  .separatorBefore(true)
                  .build()
            }));
  }

  @Override
  protected String pageSubtitle() {
    return "Run a report now, or have it sent on a schedule";
  }

  @Override
  public ListingData<ReportRow> search(SearchRequest request, HttpRequest httpRequest) {
    var text = request.searchText() == null ? "" : request.searchText().toLowerCase();
    var filters = filters(request);
    return ListingData.from(
        REPORTS.stream()
            .filter(r -> text.isBlank() || r.name().toLowerCase().contains(text))
            .filter(
                r ->
                    filters == null
                        || filters.categories == null
                        || filters.categories.isEmpty()
                        || filters.categories.contains(r.category()))
            .filter(
                r ->
                    filters == null
                        || !Boolean.TRUE.equals(filters.scheduledOnly)
                        || SCHEDULES.containsKey(r.id()))
            .map(ReportCatalogue::row)
            .toList());
  }

  public Message runNow(ReportRow row) {
    return Message.success(row.report() + " is running — you'll get it as " + row.format());
  }

  public Dialog schedule(ReportRow row) {
    return Dialog.builder()
        .headerTitle("Schedule · " + row.report())
        .width("34rem")
        .closeButtonOnHeader(true)
        .content(new ModelViewComponent(ScheduleForm.of(row.id(), row.format())))
        .build();
  }

  public Object unschedule(ReportRow row) {
    SCHEDULES.remove(row.id());
    return List.of(Message.success(row.report() + " is no longer scheduled"));
  }
}
