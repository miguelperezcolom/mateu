package io.mateu.apptemplates.adminpanel;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.apptemplates.adminpanel.apikeys.ApiKey;
import io.mateu.apptemplates.adminpanel.flags.FeatureFlag;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.http.HttpBackends;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import io.mateu.apptemplates.common.contract.ContractVerifier;
import io.mateu.apptemplates.common.contract.RecordContractCheck;
import io.mateu.apptemplates.common.identity.User;
import io.mateu.apptemplates.common.settings.Setting;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.annotation.DirtiesContext;

/**
 * The admin panel's contract, held three ways: the file loads and validates; the Java records
 * match it field for field; and the sample backend — served over binding v1 at /api — passes the
 * ContractVerifier that any real backend must pass, reads and writes. Last, the template's own
 * HTTP client (what it uses on a real backend) reads it back.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@DirtiesContext
class AdminPanelContractTest {

  @LocalServerPort int port;

  @Autowired AppTemplateContract contract;

  @Test
  void theContractLoadsWithItsCommonModules() {
    var fromDisk = AppTemplateContract.load(Path.of("app-template.yaml"));
    assertThat(fromDisk.id()).isEqualTo("admin-panel");
    assertThat(fromDisk.resources())
        .extracting(r -> r.name())
        .containsExactly(
            "users", "roles", "teams", "setting-scopes", "settings", "audit-events",
            "notifications", "api-keys", "feature-flags", "organizations");
    assertThat(fromDisk.views()).extracting(v -> v.name()).containsExactly("home", "search");
    // the classpath copy (what the app runs on) is the same contract
    assertThat(contract.resources()).hasSameSizeAs(fromDisk.resources());
  }

  @Test
  void theJavaRecordsMatchTheContract() {
    assertThat(RecordContractCheck.problems(contract, AdminPanelTypes.all())).isEmpty();
  }

  @Test
  void theSampleBackendPassesTheContractVerifier() {
    var verifier =
        new ContractVerifier(contract, "http://localhost:" + port + "/api", Map.of(), Map.of());
    var problems = verifier.verify(true);
    assertThat(problems).isEmpty();
    assertThat(verifier.checks()).isGreaterThan(40);
  }

  @Test
  void theHttpClientReadsAndActsOnTheBackend() {
    var backend =
        HttpBackends.create(contract, "http://localhost:" + port + "/api", AdminPanelTypes.all());

    var suspended =
        backend.port("users", User.class).list(Query.all().withFilter("status", "SUSPENDED"));
    assertThat(suspended.items()).extracting(User::name).containsExactly("Jonas Weber");

    var flags = backend.port("feature-flags", FeatureFlag.class);
    var result = flags.actOnSelection(List.of("ai-summaries", "bulk-export"), "enable", Map.of());
    assertThat(result.succeeded()).containsExactly("ai-summaries");
    assertThat(result.failed()).singleElement().satisfies(f -> assertThat(f.reason()).contains("already enabled"));

    var keys = backend.port("api-keys", ApiKey.class);
    assertThat(keys.act("key-201", "revoke").message()).isEqualTo("Deploy pipeline is revoked");

    var settings = backend.port("settings", Setting.class);
    var team = settings.list(Query.all().withParam("scope", "team:platform")).items();
    assertThat(team)
        .filteredOn(s -> s.key().equals("sessionTimeout"))
        .singleElement()
        .satisfies(s -> {
          assertThat(s.value()).isEqualTo("15");
          assertThat(s.setHere()).isTrue();
          assertThat(s.overrides()).isEqualTo("Organization · Lumen Works: 30");
        });
    assertThat(team)
        .filteredOn(s -> s.key().equals("twoStep"))
        .singleElement()
        .satisfies(s -> assertThat(s.sourceLabel()).isEqualTo("Organization · Lumen Works"));
  }
}
