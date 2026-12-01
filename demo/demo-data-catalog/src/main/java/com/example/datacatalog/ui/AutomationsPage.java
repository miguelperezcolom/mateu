package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.EmptyState;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.SubtitleSupplier;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;

/**
 * Automations overview: folders on the left, the folder's automations in the middle (an island:
 * searches, filters by status and pages on its own) and a run summary on the right.
 */
@Title("Overview")
public class AutomationsPage implements SubtitleSupplier {

  @Hidden String folder = "a-prod";

  @Hidden String period = "day";

  @Hidden LocalDate summaryDate = LocalDate.now();

  @Hidden String summaryStatus = "all";

  @Hidden boolean summaryAsked;

  @Override
  public String subtitle() {
    return Catalog.automations().size() + " Automations";
  }

  @Section(value = " ", frameless = true)
  @Label("")
  Callable<Component> content =
      () ->
          Columns.of(
              List.of(Columns.fixed("17rem"), Columns.fill(), Columns.fixed("16rem")),
              FolderTree.of("Folders", "auto-root", folder, "openFolder"),
              Island.of("/automations/folders/" + folder, AutomationList.class),
              summary());

  Component summary() {
    var runs = new ArrayList<Component>();
    if (summaryAsked) {
      var since = "week".equals(period) ? summaryDate.minusDays(6) : summaryDate;
      var matching =
          Catalog.automations().stream()
              .filter(a -> !a.lastRun().toLocalDate().isBefore(since))
              .filter(a -> !a.lastRun().toLocalDate().isAfter(summaryDate))
              .filter(
                  a -> "all".equals(summaryStatus) || a.status().name().equals(summaryStatus))
              .toList();
      if (!matching.isEmpty()) {
        for (var status : Catalog.RunStatus.values()) {
          var n = matching.stream().filter(a -> a.status() == status).count();
          if (n > 0) {
            runs.add(Text.builder().text(status.name() + ": " + n).build());
          }
        }
      }
    }
    var body =
        runs.isEmpty()
            ? (Component)
                EmptyState.builder()
                    .title("No results.")
                    .description("Choose a new date range and status to view data.")
                    .build()
            : VerticalLayout.builder().content(runs).build();
    return Card.builder()
        .style("flex: 0 0 15rem; min-width: 15rem;")
        .title(Text.builder().text("Summary").container(TextContainer.h3).build())
        .content(
            VerticalLayout.builder()
                .content(
                    List.of(
                        HorizontalLayout.builder()
                            .style("gap: 0;")
                            .content(List.of(periodButton("day", "Day"), periodButton("week", "Week")))
                            .build(),
                        FormField.builder()
                            .id("summaryDate")
                            .label("Date")
                            .dataType(FieldDataType.date)
                            .build(),
                        FormField.builder()
                            .id("summaryStatus")
                            .label("Status")
                            .dataType(FieldDataType.string)
                            .stereotype(FieldStereotype.select)
                            .options(statusOptions())
                            .build(),
                        Button.builder()
                            .id("summary-update")
                            .label("Update")
                            .actionId("updateSummary")
                            .build(),
                        body))
                .build())
        .build();
  }

  private Button periodButton(String value, String label) {
    return Button.builder()
        .id("period-" + value)
        .label(label)
        .actionId("setPeriod")
        .parameters(Map.of("period", value))
        .buttonStyle(value.equals(period) ? ButtonStyle.primary : ButtonStyle.secondary)
        .build();
  }

  private static List<Option> statusOptions() {
    var options = new ArrayList<Option>();
    options.add(new Option("all", "All"));
    for (var s : Catalog.RunStatus.values()) {
      options.add(new Option(s.name(), s.name()));
    }
    return options;
  }

  @Action
  Object openFolder(HttpRequest httpRequest) {
    var picked = httpRequest.runActionRq().parameters().get("folder");
    if (picked != null && Catalog.folder(picked.toString()).isPresent()) {
      folder = picked.toString();
    }
    return this;
  }

  @Action
  Object setPeriod(HttpRequest httpRequest) {
    var picked = httpRequest.runActionRq().parameters().get("period");
    if ("day".equals(picked) || "week".equals(picked)) {
      period = picked.toString();
    }
    return this;
  }

  @Action
  Object updateSummary() {
    summaryAsked = true;
    return this;
  }
}
