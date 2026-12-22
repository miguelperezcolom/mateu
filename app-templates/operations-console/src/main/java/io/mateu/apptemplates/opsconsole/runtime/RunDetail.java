package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.opsconsole.model.Run;
import io.mateu.apptemplates.opsconsole.model.Run.RunStatus;
import io.mateu.apptemplates.opsconsole.model.RunLog;
import io.mateu.apptemplates.opsconsole.model.RunSpan;
import io.mateu.apptemplates.opsconsole.model.RunStep;
import io.mateu.apptemplates.opsconsole.model.RunVariable;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.ButtonColor;
import io.mateu.uidl.data.ButtonStyle;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.data.Timeline;
import io.mateu.uidl.data.TimelineItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.SubtitleSupplier;
import io.mateu.uidl.interfaces.TitleSupplier;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * One run, at {@code runtime/run/:id} — the «Item overview» template: the run's facts on top, then
 * a tab per child resource of the contract: the steps as a timeline, the logs, the trace (spans as
 * a waterfall) and the variables. Retry and Cancel act on it. To add a tab of your own (a diagram,
 * the input document), subclass it, add a {@code @Tab} field and register the subclass's route.
 */
@ReadOnly
public class RunDetail implements TitleSupplier, SubtitleSupplier, PostHydrationHandler {

  static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm:ss");

  @Autowired Backend backend;

  @Hidden public String id;

  @Status(
      defaultStatus = StatusType.NONE,
      mappings = {
        @StatusMapping(from = "SUCCEEDED", to = StatusType.SUCCESS),
        @StatusMapping(from = "FAILED", to = StatusType.DANGER),
        @StatusMapping(from = "RUNNING", to = StatusType.INFO),
        @StatusMapping(from = "QUEUED", to = StatusType.INFO),
        @StatusMapping(from = "WAITING", to = StatusType.WARNING),
        @StatusMapping(from = "CANCELLED", to = StatusType.NONE)
      })
  public RunStatus status;

  @Label("Business key")
  public String correlationId;

  public String trigger;

  @Label("Started")
  public LocalDateTime startedAt;

  @Label("Ended")
  public LocalDateTime endedAt;

  public String duration;

  public int attempt;

  @Label("Waiting for")
  public String waitingFor;

  public String error;

  @Hidden public String resourceName;

  @Tab("Steps")
  @Label("")
  public Callable<Component> steps = this::timeline;

  @Tab("Logs")
  @Label("")
  public List<LogRow> logs = new ArrayList<>();

  @Tab("Trace")
  @Label("")
  public List<SpanRow> trace = new ArrayList<>();

  @Tab("Variables")
  @Label("")
  public List<RunVariable> variables = new ArrayList<>();

  public record LogRow(
      @Label("Time") String at,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "ERROR", to = StatusType.DANGER),
                @StatusMapping(from = "WARN", to = StatusType.WARNING),
                @StatusMapping(from = "INFO", to = StatusType.INFO)
              })
          RunLog.Level level,
      String step,
      String message) {}

  /** A span, indented under its parent (em spaces: plain ones collapse in a cell), with a text bar placing it on the run's time axis. */
  public record SpanRow(
      @Label("Span") String name,
      String service,
      @Label("Start") String start,
      @Label("Duration") String duration,
      @Label("Timeline") String bar,
      @Status(
              defaultStatus = StatusType.NONE,
              mappings = {
                @StatusMapping(from = "OK", to = StatusType.SUCCESS),
                @StatusMapping(from = "ERROR", to = StatusType.DANGER)
              })
          RunSpan.SpanStatus status) {}

  @Override
  public String title() {
    return id == null ? "Run" : "Run " + id;
  }

  @Override
  public String subtitle() {
    return resourceName;
  }

  @Override
  public void onHydrated(HttpRequest httpRequest) {
    load();
  }

  void load() {
    var port = backend.port("runs", Run.class);
    var run = port.get(id).orElseThrow(() -> io.mateu.apptemplates.common.backend.BackendException.notFound("Run " + id));
    status = run.status();
    correlationId = run.correlationId();
    trigger = run.trigger() == null ? null : run.trigger().name();
    startedAt = run.startedAt();
    endedAt = run.endedAt();
    duration = RunSearch.duration(run.durationMs());
    attempt = run.attempt();
    waitingFor = run.waitingFor();
    error = run.error();
    resourceName = run.resourceName();
    logs = port.children(id, "logs", RunLog.class, 0, 500).items().stream()
        .map(l -> new LogRow(l.at() == null ? "" : TIME.format(l.at()), l.level(), l.step(), l.message()))
        .toList();
    var spans = port.children(id, "spans", RunSpan.class, 0, 500).items();
    long total = spans.stream().mapToLong(s -> s.startOffsetMs() + s.durationMs()).max().orElse(1);
    trace = spans.stream().map(s -> span(s, spans, total)).toList();
    variables = port.children(id, "variables", RunVariable.class, 0, 500).items();
  }

  static SpanRow span(RunSpan s, List<RunSpan> all, long total) {
    int depth = 0;
    var parent = s.parentId();
    while (parent != null && depth < 8) {
      depth++;
      var p = parent;
      parent = all.stream().filter(x -> p.equals(x.id())).findFirst().map(RunSpan::parentId).orElse(null);
    }
    int width = 40;
    int from = (int) Math.round(width * (double) s.startOffsetMs() / total);
    int length = Math.max(1, (int) Math.round(width * (double) s.durationMs() / total));
    var bar = " ".repeat(Math.min(from, width)) + "█".repeat(Math.min(length, width - Math.min(from, width - 1)));
    return new SpanRow((depth == 0 ? "" : "\u2003".repeat(depth - 1) + "└ ") + s.name(), s.service(), "+" + s.startOffsetMs() + " ms",
        RunSearch.duration(s.durationMs()), bar.replace(' ', '·'), s.status());
  }

  Component timeline() {
    var items = new ArrayList<TimelineItem>();
    if (id != null) {
      for (var s : backend.port("runs", Run.class).children(id, "steps", RunStep.class, 0, 100).items()) {
        items.add(
            TimelineItem.builder()
                .title(s.name())
                .description(s.status() + (s.durationMs() == null ? "" : " · " + RunSearch.duration(s.durationMs()))
                    + (s.attempt() > 1 ? " · attempt " + s.attempt() : "") + (s.error() == null ? "" : " — " + s.error()))
                .timestamp(s.startedAt() == null ? "" : TIME.format(s.startedAt()))
                .color(switch (s.status()) {
                  case SUCCEEDED -> "success";
                  case FAILED -> "error";
                  case WAITING, RUNNING -> "warning";
                  default -> "contrast";
                })
                .build());
      }
    }
    return Timeline.builder().items(items).build();
  }

  @Toolbar(buttonStyle = ButtonStyle.primary, order = 1)
  @Label("Retry")
  public Object retry() {
    var message = backend.port("runs", Run.class).act(id, "retry").message();
    load();
    return List.of(this, Message.success(message));
  }

  @Toolbar(buttonColor = ButtonColor.error, order = 2)
  @Action(confirmationMessage = "Cancel this run? Its open tasks are closed too.")
  @Label("Cancel run")
  public Object cancel() {
    var message = backend.port("runs", Run.class).act(id, "cancel").message();
    load();
    return List.of(this, Message.success(message));
  }
}
