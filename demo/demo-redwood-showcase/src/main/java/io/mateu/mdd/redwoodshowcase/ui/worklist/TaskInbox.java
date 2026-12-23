package io.mateu.mdd.redwoodshowcase.ui.worklist;

import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.CardVariant;
import io.mateu.uidl.data.Chip;
import io.mateu.uidl.data.EmptyState;
import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.QueueGroup;
import io.mateu.uidl.data.QueueItem;
import io.mateu.uidl.data.SplitLayout;
import io.mateu.uidl.data.TaskQueue;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.TextContainer;
import io.mateu.uidl.data.Timeline;
import io.mateu.uidl.data.TimelineItem;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The «Worklist / inbox» template: the tasks of a team, in a rail of groups — assigned to me, the
 * team's unclaimed queue, done today — with the selected task's detail beside it. A team task is
 * CLAIMED from its card (it moves to "Assigned to me"); an assigned task is COMPLETED or RELEASED
 * back to the team from the detail. The header counts what matters for the shift. Documented in
 * doc/…/ux-patterns/worklist.md; the same screen in YAML is the gallery page tpl-worklist.
 */
@UI("/worklist-demo")
@Overline("Work")
@Title("My tasks · Claims team")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class TaskInbox {

  static final String ME = "you";

  /** One task; {@code assignee} null = in the team queue; {@code done} = completed today. */
  public record Task(
      String id,
      String title,
      String customer,
      String kind,
      LocalDate due,
      String priority,
      String assignee,
      boolean done) {

    Task withAssignee(String who) {
      return new Task(id, title, customer, kind, due, priority, who, done);
    }

    Task completed() {
      return new Task(id, title, customer, kind, due, priority, assignee, true);
    }
  }

  static final LocalDate TODAY = LocalDate.of(2027, 2, 10);

  /** The team's tasks, shared by every request (a demo store). */
  static final Map<String, Task> TASKS = new ConcurrentHashMap<>();

  static {
    for (var t :
        List.of(
            new Task("T-311", "Approve repair estimate", "Marta Iglesias", "Approval",
                TODAY.minusDays(1), "High", ME, false),
            new Task("T-318", "Call back about missing receipt", "Oskar Nyberg", "Call",
                TODAY, "Normal", ME, false),
            new Task("T-322", "Check photos of water damage", "Aiko Tanaka", "Review",
                TODAY.plusDays(2), "Normal", ME, false),
            new Task("T-325", "Verify bank details", "Pieter de Vries", "Check",
                TODAY, "High", null, false),
            new Task("T-327", "Second opinion on total loss", "Grace Mensah", "Review",
                TODAY.plusDays(1), "Normal", null, false),
            new Task("T-330", "Send settlement letter", "Luca Romano", "Letter",
                TODAY.plusDays(3), "Low", null, false),
            new Task("T-301", "Register new claim", "Hana Novak", "Intake",
                TODAY, "Normal", ME, true))) {
      TASKS.put(t.id(), t);
    }
  }

  @Hidden String selected = "T-311";

  @KPI
  @Label("Assigned to me")
  int mine;

  @KPI
  @Label("Overdue")
  int overdue;

  @KPI
  @Label("Unclaimed in the team")
  int unclaimed;

  @KPI
  @Label("Done today")
  int doneToday;

  public TaskInbox() {
    refreshFigures();
  }

  @Label("")
  Callable<Component> workspace =
      () ->
          SplitLayout.builder().fullWidth(true).master(queue()).detail(detail()).build();

  Component queue() {
    var mineList = new ArrayList<QueueItem>();
    var teamList = new ArrayList<QueueItem>();
    var doneList = new ArrayList<QueueItem>();
    TASKS.values().stream()
        .sorted((a, b) -> a.due().compareTo(b.due()))
        .forEach(
            t -> {
              if (t.done()) {
                doneList.add(card(t, null, null));
              } else if (t.assignee() == null) {
                teamList.add(card(t, "Claim", "claim"));
              } else {
                mineList.add(card(t, null, null));
              }
            });
    return TaskQueue.builder()
        .actionId("openTask")
        .groups(
            List.of(
                new QueueGroup("Assigned to me — " + mineList.size(), mineList),
                new QueueGroup("Team queue — " + teamList.size(), teamList),
                new QueueGroup("Done today — " + doneList.size(), doneList)))
        .build();
  }

  QueueItem card(Task t, String actionLabel, String actionId) {
    var badges = new ArrayList<Chip>();
    if (!t.done() && t.due().isBefore(TODAY)) {
      badges.add(new Chip("Overdue", "error"));
    } else if (!t.done() && t.due().equals(TODAY)) {
      badges.add(new Chip("Due today", "warning"));
    }
    if ("High".equals(t.priority())) {
      badges.add(new Chip("High", "contrast"));
    }
    badges.add(new Chip(t.kind(), "normal"));
    return QueueItem.builder()
        .id(t.id())
        .title(t.title())
        .caption(t.id() + " · " + t.customer())
        .badges(badges)
        .selected(t.id().equals(selected))
        .actionLabel(actionLabel)
        .actionId(actionId)
        .build();
  }

  Component detail() {
    var t = selected == null ? null : TASKS.get(selected);
    if (t == null) {
      return EmptyState.builder()
          .icon("vaadin:inbox")
          .title("Pick a task")
          .description("Choose a task from the list to see it here.")
          .build();
    }
    var buttons = new ArrayList<Component>();
    if (t.done()) {
      buttons.add(new Text("Completed today."));
    } else if (t.assignee() == null) {
      buttons.add(
          Button.builder()
              .label("Claim")
              .actionId("claimSelected")
              .buttonStyle(ButtonStyle.primary)
              .build());
    } else {
      buttons.add(
          Button.builder()
              .label("Complete")
              .actionId("complete")
              .buttonStyle(ButtonStyle.primary)
              .build());
      buttons.add(Button.builder().label("Release to the team").actionId("release").build());
    }
    return Card.builder()
        .variants(List.of(CardVariant.outlined))
        .title(new Text(t.title(), TextContainer.h3))
        .subtitle(new Text(t.id() + " · " + t.kind() + " · " + t.priority() + " priority"))
        .content(
            VerticalLayout.builder()
                .spacing(true)
                .content(
                    List.of(
                        new Text("Customer: " + t.customer()),
                        new Text("Due: " + t.due() + (t.due().isBefore(TODAY) ? " (overdue)" : "")),
                        new Text(
                            "Assigned to: "
                                + (t.assignee() == null ? "nobody — team queue" : t.assignee())),
                        HorizontalLayout.builder().spacing(true).content(buttons).build(),
                        new Text("History", TextContainer.h4),
                        history(t)))
                .build())
        .build();
  }

  /** What happened to the task so far — who created it, who has it. */
  static Timeline history(Task t) {
    var items = new ArrayList<TimelineItem>();
    if (t.done()) {
      items.add(TimelineItem.builder().title("Completed").description("by " + t.assignee()).build());
    }
    if (t.assignee() != null) {
      items.add(TimelineItem.builder().title("Claimed").description("by " + t.assignee()).build());
    }
    items.add(
        TimelineItem.builder()
            .title("Created")
            .description(t.kind() + " for " + t.customer())
            .timestamp(t.due().minusDays(3).toString())
            .build());
    return Timeline.builder().items(items).build();
  }

  void refreshFigures() {
    mine = 0;
    overdue = 0;
    unclaimed = 0;
    doneToday = 0;
    for (var t : TASKS.values()) {
      if (t.done()) {
        doneToday++;
      } else if (t.assignee() == null) {
        unclaimed++;
      } else {
        mine++;
        if (t.due().isBefore(TODAY)) {
          overdue++;
        }
      }
    }
  }

  // ── actions ─────────────────────────────────────────────────────────────────────────────

  @Action
  public Object openTask(HttpRequest httpRequest) {
    selected = String.valueOf(httpRequest.runActionRq().parameters().get("_item"));
    return this;
  }

  /** The Claim button on a team card: the card's id comes as {@code _item}. */
  @Action
  public Object claim(HttpRequest httpRequest) {
    return claimTask(String.valueOf(httpRequest.runActionRq().parameters().get("_item")));
  }

  @Action
  public Object claimSelected() {
    return claimTask(selected);
  }

  Object claimTask(String id) {
    var t = TASKS.get(id);
    if (t == null || t.assignee() != null) {
      return Message.warning("Someone else has already claimed it");
    }
    TASKS.put(id, t.withAssignee(ME));
    selected = id;
    refreshFigures();
    return List.of(this, Message.success(id + " is yours"));
  }

  @Action
  public Object complete() {
    var t = selected == null ? null : TASKS.get(selected);
    // which task is selected comes back from the browser: only one's own can be completed
    if (t == null || t.done() || !ME.equals(t.assignee())) {
      return Message.warning("Nothing to complete");
    }
    TASKS.put(selected, t.completed());
    // move on to the next task of mine, as a worklist does
    selected =
        TASKS.values().stream()
            .filter(x -> !x.done() && ME.equals(x.assignee()))
            .sorted((a, b) -> a.due().compareTo(b.due()))
            .map(Task::id)
            .findFirst()
            .orElse(null);
    refreshFigures();
    return List.of(this, Message.success(t.id() + " completed"));
  }

  @Action
  public Object release() {
    var t = selected == null ? null : TASKS.get(selected);
    if (t == null || t.done() || !ME.equals(t.assignee())) {
      return Message.warning("Nothing to release");
    }
    TASKS.put(selected, t.withAssignee(null));
    refreshFigures();
    return List.of(this, Message.success(t.id() + " is back in the team queue"));
  }
}
