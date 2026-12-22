package io.mateu.apptemplates.opsconsole;

import io.mateu.apptemplates.common.CommonSampleData;
import io.mateu.apptemplates.common.backend.ActionResult;
import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.http.HttpBackends;
import io.mateu.apptemplates.common.backend.memory.InMemoryResource;
import io.mateu.apptemplates.common.backend.memory.InMemoryViews;
import io.mateu.apptemplates.common.backend.memory.ItemAction;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import io.mateu.apptemplates.common.home.HomeView;
import io.mateu.apptemplates.common.home.SearchView;
import io.mateu.apptemplates.common.notifications.Notification;
import io.mateu.apptemplates.common.notifications.Notification.Severity;
import io.mateu.apptemplates.common.security.Callers;
import io.mateu.apptemplates.common.settings.InMemorySettings.Definition;
import io.mateu.apptemplates.common.settings.Setting.ValueType;
import io.mateu.apptemplates.opsconsole.model.Alert;
import io.mateu.apptemplates.opsconsole.model.Alert.AlertStatus;
import io.mateu.apptemplates.opsconsole.model.BulkOperation;
import io.mateu.apptemplates.opsconsole.model.BulkOperation.BulkStatus;
import io.mateu.apptemplates.opsconsole.model.HumanTask;
import io.mateu.apptemplates.opsconsole.model.HumanTask.Priority;
import io.mateu.apptemplates.opsconsole.model.HumanTask.TaskStatus;
import io.mateu.apptemplates.opsconsole.model.Incident;
import io.mateu.apptemplates.opsconsole.model.Incident.IncidentStatus;
import io.mateu.apptemplates.opsconsole.model.Resource;
import io.mateu.apptemplates.opsconsole.model.Resource.ResourceKind;
import io.mateu.apptemplates.opsconsole.model.Resource.ResourceStatus;
import io.mateu.apptemplates.opsconsole.model.Run;
import io.mateu.apptemplates.opsconsole.model.Run.RunStatus;
import io.mateu.apptemplates.opsconsole.model.Run.RunTrigger;
import io.mateu.apptemplates.opsconsole.model.RunLog;
import io.mateu.apptemplates.opsconsole.model.RunSpan;
import io.mateu.apptemplates.opsconsole.model.RunStep;
import io.mateu.apptemplates.opsconsole.model.RunStep.StepStatus;
import io.mateu.apptemplates.opsconsole.model.RunVariable;
import io.mateu.apptemplates.opsconsole.model.Schedule;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.function.Predicate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Where the console's data comes from: the backend at {@code app.backend.url} (any control plane
 * that implements app-template.yaml), else the in-memory sample below — an invented company's
 * workflows, jobs, services, an agent and a connector, a day of runs with their steps, logs, spans
 * and variables, the incidents and alerts they caused and the tasks they wait on.
 */
@Configuration
public class OpsConsoleBackend {

  static final List<String> PERMISSIONS =
      List.of("runs:read", "runs:operate", "incidents:operate", "catalogue:write", "settings:write", "audit:read");

  /** What a resource looks like when it runs: its steps, the service behind each, how it fails. */
  record Blueprint(
      String id, String name, ResourceKind kind, String version, String owner, ResourceStatus status,
      String description, List<String> tags, List<String> steps, List<String> services,
      String correlationPrefix, int runsPerDay, double failRate, int failingStep, String failure,
      Severity incidentSeverity) {}

  static final List<Blueprint> BLUEPRINTS =
      List.of(
          new Blueprint("order-fulfilment", "Order fulfilment", ResourceKind.workflow, "3.2", "platform",
              ResourceStatus.ACTIVE, "From a paid order to a parcel at the customer's door.", List.of("orders", "customer-facing"),
              List.of("validate-order", "reserve-stock", "charge-payment", "ship-parcel", "notify-customer"),
              List.of("orders-api", "stock-service", "payment-gateway", "carrier-api", "mailer"),
              "ORD-", 9, 0.25, 2, "Payment provider timed out after 30 s (HTTP 504)", null),
          new Blueprint("refund-approval", "Refund approval", ResourceKind.workflow, "1.4", "billing",
              ResourceStatus.ACTIVE, "A refund above the limit waits for a person to approve it.", List.of("billing", "human-in-the-loop"),
              List.of("check-eligibility", "approve-refund", "issue-refund", "notify-customer"),
              List.of("billing-api", "task-inbox", "payment-gateway", "mailer"),
              "RF-", 4, 0.0, -1, null, null),
          new Blueprint("invoice-sync", "Invoice sync", ResourceKind.job, "2.0", "billing",
              ResourceStatus.ACTIVE, "Every 30 minutes, new invoices go to the ledger.", List.of("billing", "batch"),
              List.of("fetch-invoices", "transform", "push-to-ledger"),
              List.of("billing-api", "invoice-sync", "ledger-api"),
              "INV-", 6, 0.2, 2, "Ledger API refused 3 invoices: duplicate number", null),
          new Blueprint("payment-gateway", "Payment gateway", ResourceKind.service, "5.11", "billing",
              ResourceStatus.ACTIVE, "Authorises and captures card payments.", List.of("billing", "pci"),
              List.of("authorize", "capture"), List.of("payment-gateway", "card-network"),
              "PAY-", 6, 0.0, -1, null, null),
          new Blueprint("support-triage", "Support triage agent", ResourceKind.agent, "0.9", "support",
              ResourceStatus.ACTIVE, "Classifies new tickets, drafts an answer and routes them.", List.of("support", "ai"),
              List.of("classify-ticket", "draft-answer", "route-to-team"),
              List.of("triage-agent", "model-gateway", "helpdesk-api"),
              "TCK-", 7, 0.15, 1, "Model quota exceeded for this hour (429)", null),
          new Blueprint("crm-connector", "CRM connector", ResourceKind.connector, "1.1", "growth",
              ResourceStatus.ACTIVE, "Keeps contacts in step with the CRM.", List.of("growth", "integration"),
              List.of("pull-contacts", "dedupe", "upsert"), List.of("crm-api", "crm-connector", "contacts-db"),
              "CRM-", 5, 0.0, -1, null, null),
          new Blueprint("nightly-report", "Nightly report", ResourceKind.job, "1.0", "growth",
              ResourceStatus.ACTIVE, "The figures of the day, as a PDF in everyone's inbox at 2:00.", List.of("reporting"),
              List.of("query-warehouse", "render-pdf", "email-report"), List.of("warehouse", "renderer", "mailer"),
              "RPT-", 1, 0.0, -1, null, null),
          new Blueprint("inventory-recount", "Inventory recount", ResourceKind.job, "0.3", "platform",
              ResourceStatus.PAUSED, "Weekly recount against the warehouse system. Paused during the migration.", List.of("stock"),
              List.of("count", "reconcile"), List.of("stock-service", "warehouse"),
              "CNT-", 0, 0.0, -1, null, null),
          new Blueprint("legacy-export", "Legacy export", ResourceKind.job, "0.1", "platform",
              ResourceStatus.DEPRECATED, "The old CSV export. Replaced by the CRM connector.", List.of("legacy"),
              List.of("export"), List.of("legacy-export"), "EXP-", 0, 0.0, -1, null, null));

  static final List<String> CUSTOMERS =
      List.of("Northwind Café", "Blue Harbor Outfitters", "Kestrel Books", "Juniper Dental", "Orbit Bikes",
          "Saffron & Sage", "Cobalt Studio", "Maple Lane Florist");

  @Bean
  public Backend backend(
      AppTemplateContract contract, Clock clock, @Value("${app.backend.url:}") String url) {
    if (url != null && !url.isBlank()) {
      return HttpBackends.create(contract, url, OpsConsoleTypes.all());
    }
    return sample(contract, clock);
  }

  /** The in-memory backend with its invented data. */
  public static Backend sample(AppTemplateContract contract, Clock clock) {
    return new Sample(contract, clock).backend();
  }

  /** The sample backend under construction: its resources and how they act on each other. */
  static final class Sample {

    final CommonSampleData common;
    final LocalDateTime now;
    final Random random = new Random(42);
    final Map<String, Blueprint> blueprints = new LinkedHashMap<>();
    final InMemoryResource<Resource> resources;
    final InMemoryResource<Run> runs;
    final InMemoryResource<Incident> incidents;
    final InMemoryResource<Alert> alerts;
    final InMemoryResource<BulkOperation> bulk;
    final InMemoryResource<HumanTask> tasks;
    final InMemoryResource<Schedule> schedules;
    final AppTemplateContract contract;
    int nextRun = 1000;

    Sample(AppTemplateContract contract, Clock clock) {
      this.contract = contract;
      common = new CommonSampleData(contract, clock, PERMISSIONS);
      now = common.now();
      var audit = common.audit();
      BLUEPRINTS.forEach(b -> blueprints.put(b.id(), b));

      resources = new InMemoryResource<>(contract.requireResource("resources"), Resource.class, audit, "res-");
      runs = new InMemoryResource<>(contract.requireResource("runs"), Run.class, audit, "r-");
      incidents = new InMemoryResource<>(contract.requireResource("incidents"), Incident.class, audit, "inc-");
      alerts = new InMemoryResource<>(contract.requireResource("alerts"), Alert.class, audit, "al-");
      bulk = new InMemoryResource<>(contract.requireResource("bulk-operations"), BulkOperation.class, audit, "bulk-");
      schedules = new InMemoryResource<>(contract.requireResource("schedules"), Schedule.class, audit, "sch-");
      tasks =
          new InMemoryResource<>(contract.requireResource("tasks"), HumanTask.class, audit, "t-") {
            @Override
            public PageResult<HumanTask> list(Query query) {
              // scope: mine = assigned to the caller and not done, queue = unclaimed, done = completed
              var scope = query.params().getOrDefault("scope", "all");
              Predicate<HumanTask> in =
                  switch (scope) {
                    case "mine" -> t -> me().equals(t.assignee()) && t.status() == TaskStatus.CLAIMED;
                    case "queue" -> t -> t.assignee() == null && t.status() == TaskStatus.OPEN;
                    case "done" -> t -> t.status() == TaskStatus.COMPLETED;
                    default -> t -> true;
                  };
              var all = super.list(new Query(query.q(), 0, Integer.MAX_VALUE, query.sort(), query.descending(), query.filters(), Map.of()));
              var scoped = all.items().stream().filter(in).toList();
              int from = Math.min(query.page() * query.size(), scoped.size());
              int to = Math.min(from + query.size(), scoped.size());
              return new PageResult<>(scoped.subList(from, to), scoped.size());
            }
          };

      seedRuns();
      seedResources();
      seedIncidentsAndAlerts();
      seedTasks();
      seedBulkAndSchedules();
      wireActions();
      seedSettingsAndNotifications();
    }

    Backend backend() {
      var views =
          new InMemoryViews()
              .view("home", p -> home())
              .view("metrics", p -> metrics(p.getOrDefault("window", "24h")))
              .view("search", p -> search(p.getOrDefault("q", "")));
      var ports = common.ports();
      ports.put("resources", resources);
      ports.put("runs", runs);
      ports.put("incidents", incidents);
      ports.put("alerts", alerts);
      ports.put("bulk-operations", bulk);
      ports.put("tasks", tasks);
      ports.put("schedules", schedules);
      return new Backend(contract, ports, views);
    }

    // ── seed ─────────────────────────────────────────────────────────────────────────────────

    void seedRuns() {
      var seeded = new ArrayList<Run>();
      for (var b : BLUEPRINTS) {
        for (int i = 0; i < b.runsPerDay(); i++) {
          var started = now.minusMinutes(20 + random.nextInt(24 * 60 - 30)).withSecond(random.nextInt(60));
          var failed = b.failingStep() >= 0 && random.nextDouble() < b.failRate();
          var status = failed ? RunStatus.FAILED : RunStatus.SUCCEEDED;
          seeded.add(run(b, started, status, RunTrigger.values()[random.nextInt(4)]));
        }
      }
      // the live ones: running now, waiting on people, queued, one cancelled
      seeded.add(run(blueprints.get("order-fulfilment"), now.minusSeconds(40), RunStatus.RUNNING, RunTrigger.event));
      seeded.add(run(blueprints.get("crm-connector"), now.minusMinutes(3), RunStatus.RUNNING, RunTrigger.schedule));
      seeded.add(run(blueprints.get("support-triage"), now.minusSeconds(5), RunStatus.QUEUED, RunTrigger.event));
      for (int i = 0; i < 3; i++) {
        seeded.add(run(blueprints.get("refund-approval"), now.minusHours(1 + i * 3).minusMinutes(7 * i), RunStatus.WAITING, RunTrigger.api));
      }
      seeded.add(run(blueprints.get("order-fulfilment"), now.minusHours(5), RunStatus.CANCELLED, RunTrigger.manual));
      seeded.sort(Comparator.comparing(Run::startedAt));
      seeded.forEach(r -> runs.put(renumber(r)));
      runs.child("steps", this::steps).child("logs", this::logs).child("spans", this::spans).child("variables", this::variables);
    }

    Run renumber(Run r) {
      return new Run("r-" + (nextRun++), r.resource(), r.resourceName(), r.status(), r.trigger(), r.startedAt(),
          r.endedAt(), r.durationMs(), r.attempt(), r.correlationId(), r.error(), r.waitingFor());
    }

    Run run(Blueprint b, LocalDateTime started, RunStatus status, RunTrigger trigger) {
      var correlation = b.correlationPrefix() + (10000 + random.nextInt(89999));
      long total = 0;
      for (int i = 0; i < b.steps().size(); i++) {
        total += stepMillis(correlation, i);
      }
      LocalDateTime ended = null;
      Long duration = null;
      String error = null;
      String waitingFor = null;
      switch (status) {
        case SUCCEEDED -> {
          duration = total;
          ended = started.plus(Duration.ofMillis(total));
        }
        case FAILED -> {
          long upTo = 0;
          for (int i = 0; i <= b.failingStep(); i++) {
            upTo += stepMillis(correlation, i);
          }
          duration = upTo;
          ended = started.plus(Duration.ofMillis(upTo));
          error = b.failingStep() >= 0 ? b.steps().get(b.failingStep()) + ": " + b.failure() : "Failed";
        }
        case CANCELLED -> {
          duration = stepMillis(correlation, 0) + 1500;
          ended = started.plus(Duration.ofMillis(duration));
          error = "Cancelled by Priya Raman: the customer called to cancel the order";
        }
        case WAITING -> waitingFor = "Task: approve the refund (" + b.steps().get(1) + ")";
        default -> {}
      }
      int attempt = status == RunStatus.FAILED && random.nextBoolean() ? 2 : 1;
      return new Run("tmp", b.id(), b.name(), status, trigger, started, ended, duration, attempt, correlation, error, waitingFor);
    }

    long stepMillis(String correlation, int step) {
      var r = new Random((correlation + step).hashCode());
      return 300 + r.nextInt(9000);
    }

    void seedResources() {
      for (var b : BLUEPRINTS) {
        resources.put(new Resource(b.id(), b.name(), b.kind(), b.version(), b.owner(), b.status(), b.description(),
            b.tags(), 0, 0, now.minusDays(3 + b.steps().size())));
      }
      refreshFigures();
      resources.onCreate(r -> new Resource(r.id(), r.name(), r.kind(), r.version(), r.owner(), ResourceStatus.ACTIVE,
          r.description(), r.tags() == null ? List.of() : r.tags(), 0, 0, common.now()));
      resources.onUpdate((before, after) -> new Resource(before.id(), after.name(), after.kind(), after.version(),
          after.owner(), before.status(), after.description(), after.tags(), before.runs24h(), before.failureRate(), common.now()));
    }

    void refreshFigures() {
      for (var r : resources.rows()) {
        var mine = runs.rows().stream().filter(x -> x.resource().equals(r.id())).toList();
        long finished = mine.stream().filter(x -> x.status().finished()).count();
        long failed = mine.stream().filter(x -> x.status() == RunStatus.FAILED).count();
        resources.put(r.withFigures(mine.size(), finished == 0 ? 0 : Math.round(100.0 * failed / finished) / 100.0));
      }
    }

    void seedIncidentsAndAlerts() {
      var failed = runs.rows().stream().filter(r -> r.status() == RunStatus.FAILED).toList();
      int n = 300;
      for (int i = 0; i < failed.size(); i++) {
        var r = failed.get(i);
        var b = blueprints.get(r.resource());
        var step = b.steps().get(b.failingStep());
        var severity = switch (b.id()) {
          case "order-fulfilment" -> io.mateu.apptemplates.opsconsole.model.Severity.HIGH;
          case "invoice-sync" -> io.mateu.apptemplates.opsconsole.model.Severity.MEDIUM;
          default -> io.mateu.apptemplates.opsconsole.model.Severity.LOW;
        };
        var status = i == 0 ? IncidentStatus.ACKNOWLEDGED : IncidentStatus.OPEN;
        incidents.put(new Incident("inc-" + (n++), step + " failed in " + b.name(), b.id(), r.id(), step, b.failure(),
            severity, status, r.endedAt(), r.attempt(), status == IncidentStatus.ACKNOWLEDGED ? "u-103" : null, null));
      }
      incidents.put(new Incident("inc-" + (n++), "render-pdf failed in Nightly report", "nightly-report", runs.rows().stream()
              .filter(r -> r.resource().equals("nightly-report")).findFirst().map(Run::id).orElse(null),
          "render-pdf", "Font cache missing on the renderer node", io.mateu.apptemplates.opsconsole.model.Severity.MEDIUM,
          IncidentStatus.RESOLVED, now.minusDays(2), 1, "u-102", "Redeployed the renderer with the font cache"));

      alerts.seed(
          new Alert("al-1", "Failure rate above 10% for 15 min", "order-fulfilment", io.mateu.apptemplates.opsconsole.model.Severity.HIGH,
              AlertStatus.FIRING, now.minusMinutes(48), 0.22, 0.10, "Payments time out: 22% of order runs failed in the last 15 minutes"),
          new Alert("al-2", "p95 duration above 20 s", "invoice-sync", io.mateu.apptemplates.opsconsole.model.Severity.MEDIUM,
              AlertStatus.FIRING, now.minusHours(2), 24.6, 20, "The ledger answers slowly since 14:00"),
          new Alert("al-3", "Queue backlog above 50", "payment-gateway", io.mateu.apptemplates.opsconsole.model.Severity.LOW,
              AlertStatus.ACKNOWLEDGED, now.minusHours(6), 63, 50, "Captures queue up during the lunch peak"),
          new Alert("al-4", "Model quota above 90%", "support-triage", io.mateu.apptemplates.opsconsole.model.Severity.MEDIUM,
              AlertStatus.RESOLVED, now.minusDays(1), 0.94, 0.90, "Quota raised to 2,000 requests an hour"));
    }

    void seedTasks() {
      var waiting = runs.rows().stream().filter(r -> r.status() == RunStatus.WAITING).toList();
      int n = 500;
      for (int i = 0; i < waiting.size(); i++) {
        var r = waiting.get(i);
        var amount = 120 + new Random(r.correlationId().hashCode()).nextInt(880);
        var mine = i == 0;
        tasks.put(new HumanTask("t-" + (n++), "Approve refund " + r.correlationId() + " (€" + amount + ")", "Approval",
            r.resource(), r.id(), mine ? "u-101" : null, "operator", mine ? TaskStatus.CLAIMED : TaskStatus.OPEN,
            amount > 600 ? Priority.HIGH : Priority.NORMAL, r.startedAt().plusHours(8), r.startedAt().plusSeconds(4), null,
            CUSTOMERS.get(i % CUSTOMERS.size()) + " asks for €" + amount + " back: the order arrived damaged. Above the €100 limit for automatic refunds."));
      }
      var triage = runs.rows().stream().filter(r -> r.resource().equals("support-triage") && r.status() == RunStatus.SUCCEEDED).findFirst();
      triage.ifPresent(r -> tasks.put(new HumanTask("t-" + 510, "Review the drafted answer to " + r.correlationId(), "Review",
          r.resource(), r.id(), "u-101", "operator", TaskStatus.COMPLETED, Priority.NORMAL, r.startedAt().plusHours(4),
          r.startedAt().plusMinutes(1), "approved", "The agent's confidence was below 0.7, so a person reads the answer before it is sent.")));
      tasks.put(new HumanTask("t-" + 511, "Confirm the stock recount can resume", "Decision", "inventory-recount", null,
          null, "admin", TaskStatus.OPEN, Priority.LOW, now.plusDays(2), now.minusDays(1), null,
          "The recount is paused for the warehouse migration. Resume it when the new system is the source of truth."));
    }

    void seedBulkAndSchedules() {
      bulk.seed(
          new BulkOperation("bulk-41", "retry", "Order fulfilment · FAILED runs", 12, 12, 0, BulkStatus.COMPLETED, "Priya Raman",
              now.minusDays(1).withHour(9).withMinute(30).withSecond(0).withNano(0), now.minusDays(1).withHour(9).withMinute(31).withSecond(12).withNano(0)),
          new BulkOperation("bulk-42", "cancel", "A selection of 4 runs", 4, 3, 1, BulkStatus.PARTIAL, "Tomás Ferreira",
              now.minusHours(7).withSecond(0).withNano(0), now.minusHours(7).withSecond(4).withNano(0)));
      schedules.seed(
          new Schedule("sch-1", "nightly-report", "0 2 * * *", "Europe/Madrid", true, now.toLocalDate().plusDays(1).atTime(2, 0),
              now.toLocalDate().atTime(2, 0), RunStatus.SUCCEEDED),
          new Schedule("sch-2", "invoice-sync", "*/30 * * * *", "UTC", true, now.plusMinutes(30 - now.getMinute() % 30).withSecond(0),
              now.minusMinutes(now.getMinute() % 30).withSecond(0), RunStatus.FAILED),
          new Schedule("sch-3", "crm-connector", "0 * * * *", "UTC", true, now.plusHours(1).withMinute(0).withSecond(0),
              now.withMinute(0).withSecond(0), RunStatus.SUCCEEDED),
          new Schedule("sch-4", "inventory-recount", "0 4 * * 0", "Europe/Madrid", false, null,
              now.minusDays(9).withHour(4).withMinute(0).withSecond(0), RunStatus.SUCCEEDED));
      schedules.onCreate(s -> new Schedule(s.id(), s.resource(), s.cron(), s.timeZone() == null ? "UTC" : s.timeZone(),
          s.enabled(), s.enabled() ? common.now().plusHours(1).withMinute(0).withSecond(0) : null, null, null));
      schedules.onUpdate((before, after) -> new Schedule(before.id(), after.resource(), after.cron(), after.timeZone(),
          after.enabled(), before.nextRunAt(), before.lastRunAt(), before.lastStatus()));
    }

    // ── actions ──────────────────────────────────────────────────────────────────────────────

    void wireActions() {
      resources.action("pause", (r, in) -> {
        if (r.status() != ResourceStatus.ACTIVE) {
          throw BackendException.badRequest(r.name() + " is " + r.status().name().toLowerCase(Locale.ROOT));
        }
        return ItemAction.done(r.withStatus(ResourceStatus.PAUSED, common.now()), r.name() + " is paused: new runs wait");
      });
      resources.action("resume", (r, in) -> {
        if (r.status() != ResourceStatus.PAUSED) {
          throw BackendException.badRequest(r.name() + " is not paused");
        }
        return ItemAction.done(r.withStatus(ResourceStatus.ACTIVE, common.now()), r.name() + " runs again");
      });

      runs.action("retry", (r, in) -> retry(r));
      runs.action("cancel", (r, in) -> {
        if (r.status().finished()) {
          throw BackendException.badRequest(r.id() + " has already finished (" + r.status() + ")");
        }
        tasks.rows().stream().filter(t -> r.id().equals(t.run()) && t.status() != TaskStatus.COMPLETED)
            .forEach(t -> tasks.put(t.completed("cancelled with the run")));
        return ItemAction.done(r.cancelled(common.now()), r.id() + " is cancelled");
      });
      runs.collectionAction("retry-failed", in -> {
        var only = in.get("resource") == null || String.valueOf(in.get("resource")).isBlank() ? null : String.valueOf(in.get("resource"));
        var failed = runs.rows().stream()
            .filter(r -> r.status() == RunStatus.FAILED && (only == null || only.equals(r.resource()))).toList();
        if (failed.isEmpty()) {
          return ActionResult.message("No failed runs to retry");
        }
        failed.forEach(r -> runs.put(retry(r).item()));
        var op = new BulkOperation(null, "retry", (only == null ? "All resources" : blueprints.get(only).name()) + " · FAILED runs",
            failed.size(), failed.size(), 0, BulkStatus.COMPLETED, Callers.current().name(), common.now(), common.now());
        var created = bulk.create(op);
        refreshFigures();
        return new ActionResult(failed.size() + " failed runs queued again — " + created.id(), created);
      });

      incidents.action("acknowledge", (i, in) -> {
        if (i.status() != IncidentStatus.OPEN) {
          throw BackendException.badRequest(i.id() + " is " + i.status().name().toLowerCase(Locale.ROOT));
        }
        return ItemAction.done(i.with(IncidentStatus.ACKNOWLEDGED, me(), null), i.id() + " is yours");
      });
      incidents.action("retry", (i, in) -> {
        if (i.status() == IncidentStatus.RESOLVED) {
          throw BackendException.badRequest(i.id() + " is already resolved");
        }
        var run = i.run() == null ? null : runs.get(i.run()).orElse(null);
        if (run != null && run.status() == RunStatus.FAILED) {
          runs.put(retry(run).item());
        }
        return ItemAction.done(i.with(IncidentStatus.RESOLVED, i.assignee() == null ? me() : i.assignee(), "Retried the run"),
            i.id() + ": " + (run == null ? "resolved" : run.id() + " queued again"));
      });
      incidents.action("resolve", (i, in) -> {
        if (i.status() == IncidentStatus.RESOLVED) {
          throw BackendException.badRequest(i.id() + " is already resolved");
        }
        var note = in.get("note") == null || String.valueOf(in.get("note")).isBlank() ? "Resolved" : String.valueOf(in.get("note"));
        return ItemAction.done(i.with(IncidentStatus.RESOLVED, i.assignee() == null ? me() : i.assignee(), note), i.id() + " is resolved");
      });

      alerts.action("acknowledge", (a, in) -> {
        if (a.status() != AlertStatus.FIRING) {
          throw BackendException.badRequest(a.rule() + " is not firing");
        }
        return ItemAction.done(a.with(AlertStatus.ACKNOWLEDGED), "Acknowledged: " + a.rule());
      });
      alerts.action("resolve", (a, in) -> {
        if (a.status() == AlertStatus.RESOLVED) {
          throw BackendException.badRequest(a.rule() + " is already resolved");
        }
        return ItemAction.done(a.with(AlertStatus.RESOLVED), "Resolved: " + a.rule());
      });

      tasks.action("claim", (t, in) -> {
        if (t.status() != TaskStatus.OPEN || t.assignee() != null) {
          throw BackendException.conflict("Someone else has already claimed it");
        }
        return ItemAction.done(t.assignedTo(me()), t.id() + " is yours");
      });
      tasks.action("release", (t, in) -> {
        if (t.status() != TaskStatus.CLAIMED || !me().equals(t.assignee())) {
          throw BackendException.badRequest("Only the assignee can release " + t.id());
        }
        return ItemAction.done(t.assignedTo(null), t.id() + " is back in the queue");
      });
      tasks.action("complete", (t, in) -> {
        if (t.status() != TaskStatus.CLAIMED || !me().equals(t.assignee())) {
          throw BackendException.badRequest("Claim " + t.id() + " first");
        }
        var outcome = in.get("outcome") == null ? "done" : String.valueOf(in.get("outcome"));
        if (!List.of("approved", "rejected", "done").contains(outcome)) {
          throw BackendException.badRequest("outcome must be approved, rejected or done");
        }
        // the run that waited on the task goes on
        if (t.run() != null) {
          runs.get(t.run()).filter(r -> r.status() == RunStatus.WAITING).ifPresent(r -> runs.put(r.succeeded(common.now())));
        }
        return ItemAction.done(t.completed(outcome), t.id() + " completed (" + outcome + ")");
      });

      schedules.action("run-now", (s, in) -> {
        var b = blueprints.get(s.resource());
        if (b == null) {
          throw BackendException.badRequest("Unknown resource " + s.resource());
        }
        var r = renumber(run(b, common.now(), RunStatus.QUEUED, RunTrigger.manual));
        runs.put(r);
        refreshFigures();
        return ItemAction.done(s.ranAt(common.now()), r.id() + " queued for " + b.name());
      });
      schedules.action("enable", (s, in) -> {
        if (s.enabled()) {
          throw BackendException.badRequest("already enabled");
        }
        return ItemAction.done(new Schedule(s.id(), s.resource(), s.cron(), s.timeZone(), true,
            common.now().plusHours(1).withMinute(0).withSecond(0), s.lastRunAt(), s.lastStatus()), "Schedule on");
      });
      schedules.action("disable", (s, in) -> {
        if (!s.enabled()) {
          throw BackendException.badRequest("already disabled");
        }
        return ItemAction.done(s.withEnabled(false), "Schedule off");
      });
    }

    ItemAction.Outcome<Run> retry(Run r) {
      if (r.status() != RunStatus.FAILED && r.status() != RunStatus.CANCELLED) {
        throw BackendException.badRequest(r.id() + " is " + r.status().name().toLowerCase(Locale.ROOT) + ": only a failed or cancelled run is retried");
      }
      var again = r.retried(common.now());
      return ItemAction.done(again, r.id() + " queued again (attempt " + again.attempt() + ")");
    }

    /** The caller's user id: their user record by name, else the first admin. */
    String me() {
      var name = Callers.current().name();
      return common.users().rows().stream().filter(u -> u.name().equals(name)).map(u -> u.id()).findFirst().orElse("u-101");
    }

    void seedSettingsAndNotifications() {
      common.settings(
              List.of(
                  new Definition("retries", "Retries before an incident", "Runtime", ValueType.integer, List.of()),
                  new Definition("backoff", "Retry backoff", "Runtime", ValueType.choice, List.of("fixed", "exponential")),
                  new Definition("incidentTeam", "New incidents go to", "Runtime", ValueType.string, List.of()),
                  new Definition("alertChannel", "Alert channel", "Alerts", ValueType.choice, List.of("E-mail", "Chat", "Pager")),
                  new Definition("quietHours", "Quiet hours (no pager)", "Alerts", ValueType.string, List.of()),
                  new Definition("logRetentionDays", "Keep logs (days)", "Data", ValueType.integer, List.of()),
                  new Definition("timeZone", "Time zone", "Regional", ValueType.string, List.of())))
          .set("instance", "retries", "3")
          .set("instance", "backoff", "exponential")
          .set("instance", "incidentTeam", "Platform")
          .set("instance", "alertChannel", "E-mail")
          .set("instance", "quietHours", "22:00–07:00")
          .set("instance", "logRetentionDays", "14")
          .set("instance", "timeZone", "UTC")
          .set("org:lumen", "alertChannel", "Chat")
          .set("org:lumen", "logRetentionDays", "30")
          .set("team:platform", "retries", "5")
          .set("team:platform", "alertChannel", "Pager")
          .set("user:u-101", "timeZone", "Europe/Madrid");

      var firstIncident = incidents.rows().stream().filter(i -> i.status() == IncidentStatus.OPEN).findFirst();
      var myTask = tasks.rows().stream().filter(t -> "u-101".equals(t.assignee()) && t.status() == TaskStatus.CLAIMED).findFirst();
      var notes = new ArrayList<Notification>();
      firstIncident.ifPresent(i -> notes.add(new Notification("n-1", "Incident: " + i.title(), i.error(), "Incidents",
          Severity.error, "/runtime/run/" + i.run(), true, i.openedAt())));
      myTask.ifPresent(t -> notes.add(new Notification("n-2", "Waiting for you: " + t.title(), "A run is paused until you decide.",
          "Tasks", Severity.warning, "/tasks", true, t.createdAt())));
      notes.add(new Notification("n-3", "Alert firing: failure rate above 10%", "Order fulfilment, for 15 minutes.", "Alerts",
          Severity.warning, "/runtime/alerts", true, now.minusMinutes(48)));
      notes.add(new Notification("n-4", "Bulk retry completed", "12 of 12 order runs succeeded.", "Runtime",
          Severity.success, "/runtime/bulk", false, now.minusDays(1).withHour(9).withMinute(31)));
      common.notifications().seed(notes);
    }

    // ── run children: derived from the run as it is now ────────────────────────────────────────

    List<RunStep> steps(Run r) {
      var b = blueprints.get(r.resource());
      var out = new ArrayList<RunStep>();
      var at = r.startedAt();
      int stop = switch (r.status()) {
        case SUCCEEDED -> b.steps().size();
        case FAILED -> b.failingStep();
        case WAITING -> 1;
        case RUNNING -> Math.min(2, b.steps().size() - 1);
        case CANCELLED -> 1;
        case QUEUED -> 0;
      };
      for (int i = 0; i < b.steps().size(); i++) {
        long ms = stepMillis(r.correlationId(), i);
        StepStatus status;
        String error = null;
        if (i < stop) {
          status = StepStatus.SUCCEEDED;
        } else if (i == stop) {
          status = switch (r.status()) {
            case FAILED -> StepStatus.FAILED;
            case WAITING -> StepStatus.WAITING;
            case RUNNING -> StepStatus.RUNNING;
            case CANCELLED -> StepStatus.SKIPPED;
            case QUEUED -> StepStatus.PENDING;
            default -> StepStatus.SUCCEEDED;
          };
          if (status == StepStatus.FAILED) {
            error = b.failure();
          }
        } else {
          status = r.status() == RunStatus.CANCELLED ? StepStatus.SKIPPED : StepStatus.PENDING;
        }
        boolean started = status != StepStatus.PENDING && status != StepStatus.SKIPPED;
        boolean done = status == StepStatus.SUCCEEDED || status == StepStatus.FAILED;
        out.add(new RunStep(b.steps().get(i), status, started ? at : null, done ? at.plus(Duration.ofMillis(ms)) : null,
            done ? ms : null, status == StepStatus.FAILED ? r.attempt() : 1, error));
        if (started) {
          at = at.plus(Duration.ofMillis(ms));
        }
      }
      return out;
    }

    List<RunLog> logs(Run r) {
      var out = new ArrayList<RunLog>();
      out.add(new RunLog(r.startedAt(), RunLog.Level.INFO, null, "Run " + r.id() + " started by " + r.trigger() + " for " + r.correlationId()));
      for (var s : steps(r)) {
        if (s.startedAt() == null) {
          continue;
        }
        out.add(new RunLog(s.startedAt(), RunLog.Level.INFO, s.name(), "Started " + s.name()));
        switch (s.status()) {
          case SUCCEEDED -> out.add(new RunLog(s.endedAt(), RunLog.Level.INFO, s.name(), s.name() + " done in " + s.durationMs() + " ms"));
          case FAILED -> {
            out.add(new RunLog(s.startedAt().plusSeconds(1), RunLog.Level.WARN, s.name(), "Attempt 1 failed, retrying in 2 s"));
            out.add(new RunLog(s.endedAt(), RunLog.Level.ERROR, s.name(), s.error()));
          }
          case WAITING -> out.add(new RunLog(s.startedAt().plusSeconds(1), RunLog.Level.INFO, s.name(), "Waiting for a person to decide"));
          case RUNNING -> out.add(new RunLog(s.startedAt().plusSeconds(1), RunLog.Level.DEBUG, s.name(), "Calling the downstream service"));
          default -> {}
        }
      }
      if (r.status() == RunStatus.CANCELLED) {
        out.add(new RunLog(r.endedAt(), RunLog.Level.WARN, null, r.error()));
      }
      return out;
    }

    List<RunSpan> spans(Run r) {
      var b = blueprints.get(r.resource());
      var out = new ArrayList<RunSpan>();
      var steps = steps(r);
      long total = 0;
      for (var s : steps) {
        total += s.durationMs() == null ? 0 : s.durationMs();
      }
      var failed = steps.stream().anyMatch(s -> s.status() == StepStatus.FAILED);
      out.add(new RunSpan("s0", null, r.resourceName(), b.id(), 0, total, failed ? RunSpan.SpanStatus.ERROR : RunSpan.SpanStatus.OK));
      long offset = 0;
      for (int i = 0; i < steps.size(); i++) {
        var s = steps.get(i);
        if (s.durationMs() == null) {
          continue;
        }
        var service = b.services().get(Math.min(i, b.services().size() - 1));
        var status = s.status() == StepStatus.FAILED ? RunSpan.SpanStatus.ERROR : RunSpan.SpanStatus.OK;
        out.add(new RunSpan("s" + (i + 1), "s0", s.name(), service, offset, s.durationMs(), status));
        out.add(new RunSpan("s" + (i + 1) + "a", "s" + (i + 1), "HTTP POST /" + s.name().replace('-', '/'), service,
            offset + 40, Math.max(50, s.durationMs() - 120), status));
        offset += s.durationMs();
      }
      return out;
    }

    List<RunVariable> variables(Run r) {
      var rnd = new Random(r.correlationId().hashCode());
      var out = new ArrayList<RunVariable>();
      out.add(new RunVariable("reference", r.correlationId(), "string"));
      out.add(new RunVariable("customer", CUSTOMERS.get(rnd.nextInt(CUSTOMERS.size())), "string"));
      out.add(new RunVariable("amount", String.format(Locale.ROOT, "%.2f", 20 + rnd.nextDouble() * 900), "number"));
      out.add(new RunVariable("currency", "EUR", "string"));
      out.add(new RunVariable("attempt", String.valueOf(r.attempt()), "integer"));
      out.add(new RunVariable("priority", rnd.nextBoolean() ? "standard" : "express", "string"));
      return out;
    }

    // ── views ──────────────────────────────────────────────────────────────────────────────────

    HomeView home() {
      var all = runs.rows();
      long running = all.stream().filter(r -> r.status() == RunStatus.RUNNING || r.status() == RunStatus.QUEUED).count();
      long waiting = tasks.rows().stream().filter(t -> t.status() != TaskStatus.COMPLETED).count();
      long open = incidents.rows().stream().filter(i -> i.status() != IncidentStatus.RESOLVED).count();
      long firing = alerts.rows().stream().filter(a -> a.status() == AlertStatus.FIRING).count();
      var recent = incidents.rows().stream()
          .filter(i -> i.status() != IncidentStatus.RESOLVED)
          .sorted(Comparator.comparing(Incident::openedAt).reversed())
          .limit(5)
          .map(i -> new HomeView.Recent(i.openedAt(), i.title(), i.run() + " · " + i.error(), "/runtime/run/" + i.run()))
          .toList();
      // trends stay neutral: MetricTrend has no «higher is worse» polarity, so «up» would paint
      // more incidents green (reported as a gap)
      return new HomeView(
          List.of(
              new HomeView.Kpi("running", "Running now", String.valueOf(running), null, "neutral", "queued included", "/runtime/runs"),
              new HomeView.Kpi("tasks", "Waiting on people", String.valueOf(waiting), null, "neutral", "open tasks", "/tasks"),
              new HomeView.Kpi("incidents", "Open incidents", String.valueOf(open), null, "neutral", "need a decision", "/runtime/incidents"),
              new HomeView.Kpi("alerts", "Alerts firing", String.valueOf(firing), null, "neutral", "of " + alerts.rows().size(), "/runtime/alerts")),
          List.of(runsPerHour(24), failuresByResource()),
          recent);
    }

    HomeView metrics(String window) {
      var hours = switch (window) {
        case "7d" -> 24 * 7;
        case "30d" -> 24 * 30;
        default -> 24;
      };
      var from = now.minusHours(hours);
      var in = runs.rows().stream().filter(r -> !r.startedAt().isBefore(from)).toList();
      long finished = in.stream().filter(r -> r.status().finished()).count();
      long ok = in.stream().filter(r -> r.status() == RunStatus.SUCCEEDED).count();
      var durations = in.stream().filter(r -> r.durationMs() != null).map(Run::durationMs).sorted().toList();
      long p95 = durations.isEmpty() ? 0 : durations.get(Math.max(0, (int) Math.ceil(durations.size() * 0.95) - 1));
      var byStatus = new LinkedHashMap<String, Double>();
      for (var s : RunStatus.values()) {
        byStatus.put(s.name(), (double) in.stream().filter(r -> r.status() == s).count());
      }
      return new HomeView(
          List.of(
              new HomeView.Kpi("runs", "Runs", String.valueOf(in.size()), null, "neutral", "last " + window, "/runtime/runs"),
              new HomeView.Kpi("success", "Success rate", finished == 0 ? "—" : Math.round(100.0 * ok / finished) + "%", null,
                  ok * 10 >= finished * 9 ? "up" : "down", "of finished runs", "/runtime/runs"),
              new HomeView.Kpi("p95", "p95 duration", String.format(Locale.ROOT, "%.1f s", p95 / 1000.0), null, "neutral", "finished runs", null),
              new HomeView.Kpi("resources", "Active resources",
                  String.valueOf(resources.rows().stream().filter(r -> r.status() == ResourceStatus.ACTIVE).count()), null, "neutral",
                  "of " + resources.rows().size(), "/catalogue/resources")),
          List.of(runsPerHour(Math.min(hours, 24)),
              new HomeView.ChartSpec("by-status", "Runs by status", "doughnut", List.copyOf(byStatus.keySet()),
                  List.of(new HomeView.Series("Runs", List.copyOf(byStatus.values())))),
              durationByResource()),
          List.of());
    }

    HomeView.ChartSpec runsPerHour(int hours) {
      var labels = new ArrayList<String>();
      var ok = new ArrayList<Double>();
      var failed = new ArrayList<Double>();
      for (int h = hours - 1; h >= 0; h--) {
        var start = now.minusHours(h + 1);
        var end = now.minusHours(h);
        labels.add(String.format("%02d:00", end.getHour()));
        ok.add((double) runs.rows().stream().filter(r -> r.status() != RunStatus.FAILED && in(r.startedAt(), start, end)).count());
        failed.add((double) runs.rows().stream().filter(r -> r.status() == RunStatus.FAILED && in(r.startedAt(), start, end)).count());
      }
      return new HomeView.ChartSpec("runs-per-hour", "Runs per hour", "bar", labels,
          List.of(new HomeView.Series("Succeeded or live", ok), new HomeView.Series("Failed", failed)));
    }

    static boolean in(LocalDateTime at, LocalDateTime from, LocalDateTime to) {
      return !at.isBefore(from) && at.isBefore(to);
    }

    HomeView.ChartSpec failuresByResource() {
      var labels = new ArrayList<String>();
      var data = new ArrayList<Double>();
      for (var r : resources.rows()) {
        if (r.runs24h() > 0) {
          labels.add(r.name());
          data.add(Math.round(r.failureRate() * 100.0) * 1.0);
        }
      }
      return new HomeView.ChartSpec("failure-rate", "Failure rate by resource (%)", "bar", labels,
          List.of(new HomeView.Series("Failed %", data)));
    }

    HomeView.ChartSpec durationByResource() {
      var labels = new ArrayList<String>();
      var data = new ArrayList<Double>();
      for (var r : resources.rows()) {
        var ds = runs.rows().stream().filter(x -> x.resource().equals(r.id()) && x.durationMs() != null).mapToLong(Run::durationMs).average();
        if (ds.isPresent()) {
          labels.add(r.name());
          data.add(Math.round(ds.getAsDouble() / 100.0) / 10.0);
        }
      }
      return new HomeView.ChartSpec("duration", "Average duration by resource (s)", "bar", labels,
          List.of(new HomeView.Series("Seconds", data)));
    }

    SearchView search(String q) {
      var needle = q.toLowerCase(Locale.ROOT);
      var hits = new ArrayList<SearchView.Hit>();
      runs.rows().stream()
          .filter(r -> (r.id() + " " + r.correlationId()).toLowerCase(Locale.ROOT).contains(needle))
          .limit(6)
          .forEach(r -> hits.add(new SearchView.Hit(r.id() + " · " + r.correlationId(), r.resourceName() + " · " + r.status(),
              "/runtime/run/" + r.id(), "Runs")));
      resources.rows().stream()
          .filter(r -> (r.id() + " " + r.name()).toLowerCase(Locale.ROOT).contains(needle))
          .limit(4)
          .forEach(r -> hits.add(new SearchView.Hit(r.name(), r.kind() + " · " + r.status(), "/catalogue/resources/" + r.id(), "Resources")));
      incidents.rows().stream()
          .filter(i -> (i.id() + " " + i.title()).toLowerCase(Locale.ROOT).contains(needle))
          .limit(4)
          .forEach(i -> hits.add(new SearchView.Hit(i.title(), i.id() + " · " + i.status(), "/runtime/run/" + i.run(), "Incidents")));
      return new SearchView(hits);
    }
  }
}
