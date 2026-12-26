---
title: Report catalogue with scheduling
description: The reports a team can run, found by name and category, each with its format, schedule and last run — run now, scheduled in a dialog, or unscheduled from its row.
---

**Status:** ✅ Composed template — a `SmartSearchPage` with row actions, one of which opens a schedule form in a `Dialog`

## Intent

Every back office ends up with a page of **reports**: sales by region, unpaid invoices, late
deliveries. People come to it for three things:

- **run one now**;
- **get one regularly**: every Monday at 8 to these three people, as Excel;
- **check or stop** what is already scheduled.

The catalogue shows, per report, its category and format, *whether and when* it is sent, and when
it last ran. Each report's own menu offers what fits its state: "Schedule…" or "Change schedule…",
and "Stop schedule" only when there is a schedule to stop.

![The report catalogue in Vaadin with the schedule dialog open: frequency, day, time, recipients and format](/images/docs/report-catalogue/vaadin.png)

## Solution

:::note[Imports]
The samples leave out their `import` lines and compile with single-type imports. Some names exist
in two Mateu packages (the `@Menu` annotation and the `Menu` record, `@Button` and `Button`…), so
wildcard imports of both packages fail with "reference is ambiguous" — see
[Java imports](/reference/java-imports/).
:::

| Part of the template | How |
|---|---|
| The catalogue | `SmartSearchPage<Filters, Row>`: the search box and a category filter |
| Per-report actions | a `ColumnActionGroup` column; *Stop schedule* disabled, with its reason, when not scheduled, and asking first |
| Schedule… | a row method returning a `Dialog` whose content is a form (`new ModelViewComponent(form)`) |
| The schedule | the form's fields: frequency, day, time, recipients, format; *Save* stores it and closes the dialog |
| Refresh after saving | `UICommand.closeModal("report-scheduled")` + `@SubscribeTo(event = "report-scheduled", action = "search")` on the catalogue |

```java
@UI("/report-catalogue-demo")
@Title("Reports")
@Trigger(type = TriggerType.OnLoad, actionId = "search")
@SubscribeTo(event = "report-scheduled", action = "search")
public class ReportCatalogue
    extends SmartSearchPage<ReportCatalogue.ReportFilters, ReportCatalogue.ReportRow> {

  public static class ReportFilters {
    String category;
  }

  public record ReportRow(
      String id, String report, String format, String schedule, ColumnActionGroup actions) {}

  @Override
  public ListingData<ReportRow> search(SearchRequest request, HttpRequest httpRequest) {
    return ListingData.from(List.of(new ReportRow("R-01", "Sales by region", "Excel",
        "Daily · 07:00 · 4 recipients",
        new ColumnActionGroup(new ColumnAction[] {
            new ColumnAction("runNow", "Run now"),
            new ColumnAction("schedule", "Change schedule…")}))));
  }

  public Message runNow(ReportRow row) {
    return Message.success(row.report() + " is running");
  }

  public Dialog schedule(ReportRow row) {
    return Dialog.builder()
        .headerTitle("Schedule · " + row.report())
        .closeButtonOnHeader(true)
        .content(new ModelViewComponent(new ScheduleForm()))
        .build();
  }
}

@Title("When and to whom")
class ScheduleForm {
  enum Frequency { DAILY, WEEKLY, MONTHLY }

  @NotNull Frequency frequency = Frequency.WEEKLY;
  @NotNull LocalTime at = LocalTime.of(7, 0);
  @NotEmpty @Label("Recipients (comma-separated emails)") String recipients;

  @Toolbar(buttonStyle = ButtonStyle.primary)
  public List<Object> save() {
    // store the schedule
    return List.of(Message.success("Scheduled"), UICommand.closeModal("report-scheduled"));
  }

  @Toolbar
  public UICommand cancel() {
    return UICommand.closeModal();
  }
}
```

The full demo has seven reports in four categories and a "scheduled only" filter. The schedule
summary reads like "Weekly · Mon 08:00 · 2 recipients", and *Stop schedule* asks first. It is
`ReportCatalogue` + `ScheduleForm` in `demo-redwood-showcase`, route `/report-catalogue-demo`.

### In YAML

The gallery page `tpl-report-catalogue` is served by every backend. It is a searchable `Listing`
with a category filter and an `actionGroup` column. A YAML page has no step that opens a form in a
dialog, so its row actions emit events.

## Where it works

- **Vaadin**: the catalogue, the row menu, the schedule dialog with its own title and toolbar,
  required fields checked on Save, and the catalogue searching again when the dialog closes.
- **Redwood**: the same catalogue and row menu, the dialog with the form's buttons in its footer,
  and the refresh after saving.

![The schedule dialog in Redwood](/images/docs/report-catalogue/redwood.png)

**Known gaps** (`design/framework-design-backlog.md` §16.4):

- **No recurrence field.** Frequency, day and time are three separate fields. A `schedule` /
  recurrence stereotype (daily / weekly on… / monthly on…, with a readable summary) is missing.
- **No list-of-emails field.** Recipients is a comma-separated text. A tokens / chips field with
  email validation is missing.
- *Run now* can only answer a message. Producing the file (a download, or a "your report is ready"
  inbox entry with a link) and a run history per report are left to the app.
- Redwood shows the time with seconds (`07:00:00`).
- In Vaadin the dialog's form puts its buttons in a toolbar at the top. Redwood puts them in the
  footer, which reads better for a dialog.
- In YAML, no action step opens a form in a dialog.

## When to use it

Use it for any catalogue of things that can be run on demand **and** on a schedule: reports,
exports, data syncs, reminder emails. For one-off exports from a listing, use the listing's own
export.

## Related

- [Search → results → row actions](/ux-patterns/search-results-row-actions/)
- [Worklist / inbox](/ux-patterns/worklist/)
