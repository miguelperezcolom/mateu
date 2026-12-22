package io.mateu.apptemplates.opsconsole;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.http.HttpBackends;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import io.mateu.apptemplates.common.contract.ContractVerifier;
import io.mateu.apptemplates.common.contract.RecordContractCheck;
import io.mateu.apptemplates.opsconsole.model.HumanTask;
import io.mateu.apptemplates.opsconsole.model.Incident;
import io.mateu.apptemplates.opsconsole.model.Run;
import io.mateu.apptemplates.opsconsole.model.Run.RunStatus;
import io.mateu.apptemplates.opsconsole.model.RunStep;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.annotation.DirtiesContext;

/**
 * The console's contract, held the same three ways as every template: it loads, the Java records
 * (and the run's children) match it field for field, and the sample backend over binding v1 passes
 * the ContractVerifier, reads and writes. Then the template's HTTP client drives the operator's
 * journeys end to end: retry what failed, take and complete a task (the run goes on).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext
class OpsConsoleContractTest {

  @LocalServerPort int port;

  @Autowired AppTemplateContract contract;

  @Test
  void theContractLoadsWithItsCommonModules() {
    var fromDisk = AppTemplateContract.load(Path.of("app-template.yaml"));
    assertThat(fromDisk.id()).isEqualTo("operations-console");
    assertThat(fromDisk.resources())
        .extracting(r -> r.name())
        .contains("runs", "incidents", "alerts", "bulk-operations", "tasks", "schedules", "resources", "users");
    assertThat(fromDisk.requireResource("runs").children()).extracting(c -> c.name())
        .containsExactly("steps", "logs", "spans", "variables");
    assertThat(fromDisk.views()).extracting(v -> v.name()).contains("home", "search", "metrics");
  }

  @Test
  void theJavaRecordsMatchTheContract() {
    var problems = new ArrayList<>(RecordContractCheck.problems(contract, OpsConsoleTypes.all()));
    for (var child : contract.requireResource("runs").children()) {
      problems.addAll(RecordContractCheck.compare("runs/" + child.name(), OpsConsoleTypes.runChildren().get(child.name()), child.fields()));
    }
    assertThat(problems).isEmpty();
  }

  @Test
  void theSampleBackendPassesTheContractVerifier() {
    var verifier = new ContractVerifier(contract, "http://localhost:" + port + "/api", Map.of(), Map.of());
    assertThat(verifier.verify(true)).isEmpty();
    assertThat(verifier.checks()).isGreaterThan(80);
  }

  @Test
  void anOperatorRetriesWhatFailedAndCompletesATask() {
    var backend = HttpBackends.create(contract, "http://localhost:" + port + "/api", OpsConsoleTypes.all());
    var runs = backend.port("runs", Run.class);

    // a failed run's steps stop at the failing one
    var failed = runs.list(Query.all().withFilter("status", "FAILED")).items();
    assertThat(failed).isNotEmpty();
    var steps = runs.children(failed.get(0).id(), "steps", RunStep.class, 0, 50).items();
    assertThat(steps).extracting(RunStep::status).contains(RunStep.StepStatus.FAILED);

    // retry one from its incident: the incident resolves, the run is queued again
    var incidents = backend.port("incidents", Incident.class);
    var open = incidents.list(Query.all().withFilter("status", "OPEN")).items().get(0);
    assertThat(incidents.act(open.id(), "retry").message()).contains("queued again");
    assertThat(incidents.get(open.id()).orElseThrow().status()).isEqualTo(Incident.IncidentStatus.RESOLVED);
    assertThat(runs.get(open.run()).orElseThrow().status()).isEqualTo(RunStatus.QUEUED);

    // retry every other failed run as one bulk operation
    var bulk = runs.actOnCollection("retry-failed", Map.of());
    assertThat(bulk.message()).contains("failed runs queued again");
    assertThat(runs.list(Query.all().withFilter("status", "FAILED")).total()).isZero();

    // a running run is not retried: the batch says why, per run
    var running = runs.list(Query.all().withFilter("status", "RUNNING")).items().get(0);
    var batch = runs.actOnSelection(List.of(running.id()), "retry", Map.of());
    assertThat(batch.failed()).singleElement().satisfies(f -> assertThat(f.reason()).contains("only a failed or cancelled run"));

    // the task inbox: claim from the queue, approve, and the waiting run goes on
    var tasks = backend.port("tasks", HumanTask.class);
    var queue = tasks.list(Query.all().withParam("scope", "queue")).items();
    var approval = queue.stream().filter(t -> "Approval".equals(t.kind())).findFirst().orElseThrow();
    tasks.act(approval.id(), "claim");
    assertThat(tasks.list(Query.all().withParam("scope", "mine")).items()).extracting(HumanTask::id).contains(approval.id());
    assertThat(tasks.act(approval.id(), "complete", Map.of("outcome", "approved"), Map.of()).message()).contains("approved");
    assertThat(runs.get(approval.run()).orElseThrow().status()).isEqualTo(RunStatus.SUCCEEDED);
  }
}
