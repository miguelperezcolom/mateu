package io.mateu.mdd.redwoodshowcase.ui.reports;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.UICommand;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

/**
 * The dialog that schedules a report of the {@link ReportCatalogue}: how often, when, to whom and in
 * which format. Saving stores the schedule and closes the dialog; the catalogue shows it on its
 * next search.
 */
@Title("When and to whom")
public class ScheduleForm {

  public enum Frequency {
    DAILY,
    WEEKLY,
    MONTHLY
  }

  public enum Format {
    PDF,
    EXCEL,
    CSV
  }

  @Hidden String reportId;

  @NotNull Frequency frequency = Frequency.WEEKLY;

  @Label("Day (weekly)")
  DayOfWeek day = DayOfWeek.MONDAY;

  @NotNull LocalTime at = LocalTime.of(7, 0);

  @NotEmpty
  @Label("Recipients (comma-separated emails)")
  String recipients;

  Format format = Format.PDF;

  static ScheduleForm of(String reportId, String format) {
    var form = new ScheduleForm();
    form.reportId = reportId;
    form.format =
        switch (format) {
          case "Excel" -> Format.EXCEL;
          case "CSV" -> Format.CSV;
          default -> Format.PDF;
        };
    return form;
  }

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public List<Object> save() {
    // the report's id is hidden page state: it comes back from the browser
    if (ReportCatalogue.REPORTS.stream().noneMatch(r -> r.id().equals(reportId))) {
      return List.of(Message.error("No such report"));
    }
    var count = recipients == null ? 0 : recipients.split(",").length;
    var when =
        switch (frequency) {
          case DAILY -> "Daily · " + at;
          case WEEKLY ->
              "Weekly · " + day.name().charAt(0) + day.name().substring(1, 3).toLowerCase() + " " + at;
          case MONTHLY -> "Monthly · 1st " + at;
        };
    ReportCatalogue.SCHEDULES.put(
        reportId, when + " · " + count + (count == 1 ? " recipient" : " recipients"));
    return List.of(Message.success("Scheduled: " + when), UICommand.closeModal("report-scheduled"));
  }

  @Toolbar
  public UICommand cancel() {
    return UICommand.closeModal();
  }
}
