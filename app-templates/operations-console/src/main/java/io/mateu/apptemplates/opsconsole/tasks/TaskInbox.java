package io.mateu.apptemplates.opsconsole.tasks;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.opsconsole.model.HumanTask;
import io.mateu.apptemplates.opsconsole.model.HumanTask.Priority;
import io.mateu.apptemplates.opsconsole.model.HumanTask.TaskStatus;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.PageWidth;
import io.mateu.uidl.annotations.PageWidthStyle;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonColor;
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
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The human-task inbox — the «Worklist» template over the {@code tasks} resource: a rail of groups
 * (assigned to me, the queue, done) with the selected task beside it. Claim takes a task from the
 * queue; Approve / Reject / Done complete it — and the run that waited on it goes on; Release hands
 * it back.
 */
@Overline("Work")
@Title("Tasks")
@PageWidth(PageWidthStyle.FULL_WIDTH)
public class TaskInbox implements PostHydrationHandler {

  static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("d MMM, HH:mm");

  @Autowired Backend backend;

  @Hidden public String selected;

  @KPI
  @Label("Assigned to me")
  public int mine;

  @KPI
  @Label("Waiting in the queue")
  public int queued;

  @KPI
  @Label("Overdue")
  public int overdue;

  @Label("")
  public Callable<Component> workspace =
      () -> SplitLayout.builder().fullWidth(true).master(queue()).detail(detail()).build();

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    refresh();
  }

  List<HumanTask> scope(String scope) {
    return port().list(Query.page(0, 200).withParam("scope", scope)).items().stream()
        .sorted(Comparator.comparing(HumanTask::dueAt, Comparator.nullsLast(Comparator.naturalOrder())))
        .toList();
  }

  void refresh() {
    var my = scope("mine");
    var queue = scope("queue");
    mine = my.size();
    queued = queue.size();
    var now = LocalDateTime.now();
    overdue = (int) java.util.stream.Stream.concat(my.stream(), queue.stream())
        .filter(t -> t.dueAt() != null && t.dueAt().isBefore(now)).count();
    if (selected == null) {
      selected = !my.isEmpty() ? my.get(0).id() : !queue.isEmpty() ? queue.get(0).id() : null;
    }
  }

  Component queue() {
    var groups = new ArrayList<QueueGroup>();
    var my = scope("mine");
    var queue = scope("queue");
    var done = scope("done");
    groups.add(new QueueGroup("Assigned to me — " + my.size(), my.stream().map(t -> card(t, null, null)).toList()));
    groups.add(new QueueGroup("Queue — " + queue.size(), queue.stream().map(t -> card(t, "Claim", "claim")).toList()));
    groups.add(new QueueGroup("Done — " + done.size(), done.stream().map(t -> card(t, null, null)).toList()));
    return TaskQueue.builder().actionId("openTask").groups(groups).build();
  }

  QueueItem card(HumanTask t, String actionLabel, String actionId) {
    var badges = new ArrayList<Chip>();
    if (t.status() != TaskStatus.COMPLETED && t.dueAt() != null && t.dueAt().isBefore(LocalDateTime.now())) {
      badges.add(new Chip("Overdue", "error"));
    }
    if (t.priority() == Priority.HIGH) {
      badges.add(new Chip("High", "contrast"));
    }
    badges.add(new Chip(t.kind(), "normal"));
    return QueueItem.builder()
        .id(t.id())
        .title(t.title())
        .caption(t.id() + (t.run() == null ? "" : " · run " + t.run()))
        .badges(badges)
        .selected(t.id().equals(selected))
        .actionLabel(actionLabel)
        .actionId(actionId)
        .build();
  }

  Component detail() {
    var t = selected == null ? null : port().get(selected).orElse(null);
    if (t == null) {
      return EmptyState.builder()
          .icon("vaadin:inbox")
          .title("Nothing waiting for you")
          .description("Claim a task from the queue to work on it.")
          .build();
    }
    var buttons = new ArrayList<Component>();
    switch (t.status()) {
      case COMPLETED -> buttons.add(new Text("Completed" + (t.outcome() == null ? "" : ": " + t.outcome()) + "."));
      case OPEN -> buttons.add(Button.builder().label("Claim").actionId("claimSelected").buttonStyle(ButtonStyle.primary).build());
      case CLAIMED -> {
        if ("Approval".equals(t.kind())) {
          buttons.add(Button.builder().label("Approve").actionId("approve").buttonStyle(ButtonStyle.primary).build());
          buttons.add(Button.builder().label("Reject").actionId("reject").color(ButtonColor.error).build());
        } else {
          buttons.add(Button.builder().label("Done").actionId("done").buttonStyle(ButtonStyle.primary).build());
        }
        buttons.add(Button.builder().label("Release to the queue").actionId("release").build());
      }
    }
    var facts = new ArrayList<Component>();
    facts.add(new Text(t.detail() == null ? "" : t.detail()));
    facts.add(new Text("Resource: " + t.resource() + (t.run() == null ? "" : " · run " + t.run())));
    facts.add(new Text("Due: " + (t.dueAt() == null ? "—" : WHEN.format(t.dueAt())) + " · " + t.priority() + " priority"));
    facts.add(new Text("For: " + (t.assignee() == null ? "the " + t.candidateRole() + " queue" : "you")));
    facts.add(HorizontalLayout.builder().spacing(true).content(buttons).build());
    return Card.builder()
        .variants(List.of(CardVariant.outlined))
        .title(new Text(t.title(), TextContainer.h3))
        .subtitle(new Text(t.id() + " · " + t.kind()))
        .content(VerticalLayout.builder().spacing(true).content(facts).build())
        .build();
  }

  // ── actions ─────────────────────────────────────────────────────────────────────────────

  @Action
  public Object openTask(HttpRequest httpRequest) {
    selected = String.valueOf(httpRequest.runActionRq().parameters().get("_item"));
    refresh();
    return this;
  }

  @Action
  public Object claim(HttpRequest httpRequest) {
    return act(String.valueOf(httpRequest.runActionRq().parameters().get("_item")), "claim", Map.of());
  }

  @Action
  public Object claimSelected() {
    return act(selected, "claim", Map.of());
  }

  @Action
  public Object approve() {
    return act(selected, "complete", Map.of("outcome", "approved"));
  }

  @Action
  public Object reject() {
    return act(selected, "complete", Map.of("outcome", "rejected"));
  }

  @Action
  public Object done() {
    return act(selected, "complete", Map.of("outcome", "done"));
  }

  @Action
  public Object release() {
    return act(selected, "release", Map.of());
  }

  Object act(String id, String action, Map<String, Object> input) {
    try {
      var message = port().act(id, action, input, Map.of()).message();
      selected = id;
      if ("complete".equals(action)) {
        selected = null; // move on to the next task, as a worklist does
      }
      refresh();
      return List.of(this, Message.success(message));
    } catch (BackendException e) {
      refresh();
      return List.of(this, Message.warning(e.getMessage()));
    }
  }

  ResourcePort<HumanTask> port() {
    return backend.port("tasks", HumanTask.class);
  }
}
