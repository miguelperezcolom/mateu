package com.example.datacatalog.ui;

import com.example.datacatalog.Catalog;
import com.example.datacatalog.Catalog.Activity;
import com.example.datacatalog.Catalog.Automation;
import com.example.datacatalog.Catalog.RunStatus;
import com.example.datacatalog.Catalog.Step;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Breadcrumb;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Kanban;
import io.mateu.uidl.data.KanbanCard;
import io.mateu.uidl.data.KanbanColumn;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.ProgressBar;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.TextSize;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.BreadcrumbsSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;

/**
 * An automation's workflow: a palette of starting sources and activities on the left, the steps as
 * columns on the right (drag an activity to another step, or to "New step"), and the summary /
 * workflow / last-run cards on top.
 */
public class WorkflowPage implements TitleSupplier, BreadcrumbsSupplier {

  static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("MM/dd/yyyy h:mm a", Locale.ENGLISH);

  static final List<String> SOURCES = List.of("Schedule", "File Drop", "Trigger");

  static final List<String> ACTIVITIES =
      List.of("Data Copy or Import", "Data Extract", "File Transfer", "Filter", "Fire Event",
          "SQL Query", "Send Email", "Refresh Group", "Report Definition");

  @Hidden String id;

  @Hidden String source = "Schedule";

  String id(HttpRequest httpRequest) {
    if (httpRequest != null && httpRequest.runActionRq() != null) {
      var route = httpRequest.runActionRq().route();
      var marker = "/a/";
      if (route != null && route.contains(marker)) {
        var v = route.substring(route.indexOf(marker) + marker.length()).split("[/?]")[0];
        if (!v.isBlank()) {
          id = v;
        }
      }
    }
    return id;
  }

  Automation automation() {
    return Catalog.automation(id).orElseThrow(() -> new IllegalStateException("No such automation"));
  }

  @Override
  public String title() {
    return id == null ? "Automation" : automation().name();
  }

  @Override
  public List<Breadcrumb> breadcrumbs(HttpRequest httpRequest) {
    id(httpRequest);
    return List.of(new Breadcrumb("Browse all automations", "/automations"));
  }

  @Section(value = " ", frameless = true)
  @Label("")
  Callable<Component> content =
      () ->
          VerticalLayout.builder()
              .style("width: 100%; gap: 1rem;")
              .content(
                  List.of(
                      header(),
                      Columns.of(
                          List.of(Columns.fixed("15rem"), Columns.fill()), palette(), board())))
              .build();

  Component header() {
    var a = automation();
    var steps = Catalog.workflow(id);
    var activities = steps.stream().mapToInt(s -> s.activities().size()).sum();
    var running = a.status() == RunStatus.Running;
    var done = running ? Math.max(1, steps.size() / 2) : steps.size();
    return HorizontalLayout.builder()
        .style("gap: 1rem; flex-wrap: wrap;")
        .content(
            List.of(
                tile("Summary", WHEN.format(a.lastRun()), "Last saved", null),
                tile("Workflow", activities + " activities", "In " + steps.size() + " steps", null),
                tile(
                    "Activity",
                    running ? "Running" : a.status().name(),
                    running ? "Running step " + done + " of " + steps.size() : "Last run",
                    ProgressBar.builder()
                        .min(0)
                        .max(Math.max(1, steps.size()))
                        .value(done)
                        .build())))
        .build();
  }

  private static Component tile(String overline, String value, String caption, Component extra) {
    var body = new ArrayList<Component>();
    body.add(Text.builder().text(overline.toUpperCase()).size(TextSize.xs).noMargins(true).build());
    body.add(Text.builder().text(value).size(TextSize.l).noMargins(true).build());
    body.add(Text.builder().text(caption).size(TextSize.xs).noMargins(true).build());
    if (extra != null) {
      body.add(extra);
    }
    return Card.builder()
        .style("min-width: 12rem;")
        .content(VerticalLayout.builder().style("gap: .125rem;").content(body).build())
        .build();
  }

  Component palette() {
    var items = new ArrayList<Component>();
    items.add(Text.builder().text("Starting sources").container(TextContainer.h4).noMargins(true).build());
    for (var s : SOURCES) {
      items.add(paletteButton("⏱ " + s, "setSource", s, s.equals(source)));
    }
    items.add(Text.builder().text("Activities").container(TextContainer.h4).noMargins(true).build());
    for (var t : ACTIVITIES) {
      items.add(paletteButton("＋ " + t, "addActivity", t, false));
    }
    return VerticalLayout.builder()
        .style("flex: 0 0 14rem; gap: .25rem; padding: .75rem; border: 1px solid #d8dde6; border-radius: .25rem;")
        .content(items)
        .build();
  }

  private static Button paletteButton(String label, String actionId, String value, boolean on) {
    return Button.builder()
        .id(actionId + "-" + value.replaceAll("\\W", ""))
        .label(label)
        .actionId(actionId)
        .parameters(Map.of("type", value))
        .buttonStyle(on ? ButtonStyle.secondary : ButtonStyle.tertiary)
        .style("align-self: flex-start; width: fit-content; white-space: nowrap;")
        .build();
  }

  Component board() {
    var columns = new ArrayList<KanbanColumn>();
    columns.add(
        KanbanColumn.builder()
            .id("source")
            .title("Starting source")
            .cards(List.of(KanbanCard.builder().id("source").title(source).description("Configure").build()))
            .build());
    var steps = Catalog.workflow(id);
    for (int i = 0; i < steps.size(); i++) {
      var step = steps.get(i);
      var n = i + 1;
      var cards = new ArrayList<KanbanCard>();
      for (int j = 0; j < step.activities().size(); j++) {
        var act = step.activities().get(j);
        cards.add(
            KanbanCard.builder()
                .id(act.id())
                .title(n + "." + (j + 1) + " " + act.type())
                .description(act.name())
                .badge(icon(act.type()))
                .build());
      }
      columns.add(
          KanbanColumn.builder()
              .id(step.id())
              .title("Step " + n + " · " + step.description())
              .cards(cards)
              .build());
    }
    columns.add(KanbanColumn.builder().id("new").title("＋ New step").cards(List.of()).build());
    return Kanban.builder()
        .id("workflow")
        .style("flex: 1 1 0; min-width: 0; overflow-x: auto;")
        .columns(columns)
        .moveActionId("moveActivity")
        .build();
  }

  private static String icon(String type) {
    return switch (type) {
      case "SQL Query" -> "🗄️ SQL";
      case "Import", "Data Copy or Import" -> "📥 Import";
      case "Data Extract" -> "📤 Extract";
      case "File Transfer" -> "🔁 Transfer";
      case "Send Email" -> "✉️ Email";
      default -> "⚙️";
    };
  }

  @Action
  Object setSource(HttpRequest httpRequest) {
    var t = String.valueOf(httpRequest.runActionRq().parameters().get("type"));
    if (SOURCES.contains(t)) {
      source = t;
    }
    return this;
  }

  /** A palette click adds the activity to the last step. */
  @Action
  Object addActivity(HttpRequest httpRequest) {
    var t = String.valueOf(httpRequest.runActionRq().parameters().get("type"));
    var steps = Catalog.workflow(id);
    if (steps.isEmpty()) {
      steps.add(new Step("st" + System.nanoTime(), "New step", new ArrayList<>()));
    }
    var last = steps.get(steps.size() - 1);
    var acts = new ArrayList<>(last.activities());
    acts.add(new Activity("ac" + System.nanoTime(), t, "New " + t));
    steps.set(steps.size() - 1, new Step(last.id(), last.description(), acts));
    return this;
  }

  /** Dropping a card on another step moves the activity there ("New step" creates one). */
  @Action
  Object moveActivity(HttpRequest httpRequest) {
    var params = httpRequest.runActionRq().parameters();
    var card = String.valueOf(params.get("_cardId"));
    var to = String.valueOf(params.get("_toColumnId"));
    var steps = Catalog.workflow(id);
    Activity moving = null;
    for (int i = 0; i < steps.size(); i++) {
      var s = steps.get(i);
      var hit = s.activities().stream().filter(a -> a.id().equals(card)).findFirst();
      if (hit.isPresent()) {
        moving = hit.get();
        var rest = new ArrayList<>(s.activities());
        rest.remove(moving);
        steps.set(i, new Step(s.id(), s.description(), rest));
      }
    }
    if (moving == null) {
      return this;
    }
    if ("new".equals(to)) {
      steps.add(new Step("st" + System.nanoTime(), "New step", new ArrayList<>(List.of(moving))));
    } else {
      for (int i = 0; i < steps.size(); i++) {
        var s = steps.get(i);
        if (s.id().equals(to)) {
          var acts = new ArrayList<>(s.activities());
          acts.add(moving);
          steps.set(i, new Step(s.id(), s.description(), acts));
        }
      }
    }
    steps.removeIf(s -> s.activities().isEmpty());
    return this;
  }

  @Toolbar
  Object stop() {
    return new Message(automation().name() + " stopped");
  }

  @Toolbar
  Object save() {
    return new Message("Workflow saved");
  }
}
