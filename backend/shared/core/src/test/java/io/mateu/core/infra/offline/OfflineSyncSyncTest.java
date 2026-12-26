package io.mateu.core.infra.offline;

import static io.mateu.core.infra.offline.OfflineFixtures.J1;
import static io.mateu.core.infra.offline.OfflineFixtures.J2;
import static io.mateu.core.infra.offline.OfflineFixtures.JOBS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.WireMapper;
import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Offline operation, server side (design/offline/protocol.md §2): the manifest, the packs, the
 * pulls and the pushes of an app's datasets, with every check an online save goes through.
 */
class OfflineSyncSyncTest {

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    OfflineManifests.reset();
    mateu = TestMateu.withUisAndBeans(OfflineFixtures.sources(), OfflineFixtures.Shell.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
    OfflineManifests.reset();
  }

  @BeforeEach
  void reset() {
    OfflineFixtures.reset();
    IdempotencyKeys.clear();
  }

  static UIIncrementDto run(String actionId, Map<String, Object> parameters) {
    return run(actionId, parameters, Map.of());
  }

  static UIIncrementDto run(
      String actionId, Map<String, Object> parameters, Map<String, String> headers) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("")
            .consumedRoute("")
            .serverSideType(OfflineFixtures.Shell.class.getName())
            .actionId(actionId)
            .initiatorComponentId("app")
            .componentState(Map.of())
            .parameters(parameters)
            .build(),
        headers);
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> data(UIIncrementDto answer, String key) {
    var json = (Map<String, Object>) WireMapper.shared().convertValue(answer, Map.class);
    var fragments = (List<Map<String, Object>>) json.get("fragments");
    var data = (Map<String, Object>) fragments.get(0).get("data");
    return (Map<String, Object>) data.get(key);
  }

  static Map<String, Object> manifest(Map<String, String> headers) {
    return data(run(OfflineActions.MANIFEST, Map.of(), headers), OfflineActions.MANIFEST_KEY);
  }

  static Map<String, Object> pull(String dataset, String cursor, Map<String, String> headers) {
    var parameters = new HashMap<String, Object>();
    parameters.put("dataset", dataset);
    parameters.put("cursor", cursor);
    return data(run(OfflineActions.PULL, parameters, headers), OfflineActions.PULL_KEY);
  }

  static Map<String, Object> push(String dataset, Map<String, Object> change) {
    return push(dataset, change, Map.of(), Map.of());
  }

  static Map<String, Object> push(
      String dataset,
      Map<String, Object> change,
      Map<String, Object> extra,
      Map<String, String> headers) {
    var parameters = new HashMap<String, Object>(extra);
    parameters.put("dataset", dataset);
    parameters.put("change", change);
    return data(run(OfflineActions.PUSH, parameters, headers), OfflineActions.PUSH_KEY);
  }

  static Map<String, Object> change(
      String key, String op, Map<String, Object> record, Map<String, Object> changed, Object base) {
    var change = new LinkedHashMap<String, Object>();
    change.put("key", key);
    change.put("op", op);
    change.put("record", record);
    change.put("changedFields", changed);
    change.put("baseVersion", base);
    change.put("madeAt", "2026-11-29T10:00:00Z");
    change.put("changeId", "chg-" + key + "-" + op + "-" + base);
    return change;
  }

  @SuppressWarnings("unchecked")
  static List<Map<String, Object>> list(Map<String, Object> map, String key) {
    return (List<Map<String, Object>>) map.get(key);
  }

  // ------------------------------------------------------------------ manifest

  @Test
  void theManifestListsTheDatasetsTheCallerMayHoldAndTheOfflineScreens() {
    var manifest = manifest(Map.of());
    assertThat(list(manifest, "datasets"))
        .extracting(d -> d.get("name"))
        .containsExactly("jobs", "parts", "readings", "inspections");
    var jobs = list(manifest, "datasets").get(0);
    assertThat(jobs)
        .containsEntry("direction", "both")
        .containsEntry("key", "id")
        .containsEntry("conflicts", "ask")
        .containsEntry("preload", "always")
        .containsEntry("keepForSeconds", 604800L)
        .containsEntry("canCreateOffline", true)
        .containsEntry("versionField", "version");
    assertThat((String) jobs.get("schema")).hasSize(64);
    assertThat(list(manifest, "routes"))
        .containsExactly(
            Map.of("route", "/jobs", "dataset", "jobs"),
            Map.of("route", "/parts", "dataset", "parts"));
  }

  @Test
  void aDatasetRestrictedToSomeCallersIsListedOnlyForThem() {
    var manager = manifest(TestIdentities.headersWithRoles("manager"));
    assertThat(list(manager, "datasets")).extracting(d -> d.get("name")).contains("payroll");
    assertThatThrownBy(() -> pull("payroll", null, Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    assertThat(list(pull("payroll", null, TestIdentities.headersWithRoles("manager")), "upserts"))
        .hasSize(1);
  }

  @Test
  void aKeyThatIsNoUuidCannotCreateOffline() {
    var readings =
        list(manifest(Map.of()), "datasets").stream()
            .filter(d -> "readings".equals(d.get("name")))
            .findFirst()
            .orElseThrow();
    assertThat(readings).containsEntry("canCreateOffline", false).containsEntry("direction", "up");
    assertThatThrownBy(
            () -> push("readings", change("7", "create", Map.of("value", "12"), null, null)))
        .isInstanceOf(MateuForbiddenException.class);
  }

  @Test
  void theAppSaysItWorksOffline() {
    var load = mateu.sync("");
    assertThat(String.valueOf(WireMapper.shared().convertValue(load, Map.class)))
        .contains("offline=true");
  }

  // ------------------------------------------------------------------ pull

  /** Nobody signed in: the device waits for its user, it isn't told that they may not. */
  @Test
  void aDatasetForARoleWaitsForItsUserToSignIn() {
    var other = TestIdentities.headersWithRoles("other");
    assertThat(manifest(TestIdentities.headersWithRoles("manager"))).doesNotContainKey("signedOut");
    assertThat(manifest(other)).doesNotContainKey("signedOut");
    assertThat(manifest(Map.of())).containsEntry("signedOut", true);
    assertThat(statusOf("payroll", Map.of())).isEqualTo(401);
    assertThat(statusOf("payroll", other)).isEqualTo(403);
    assertThat(statusOf("nothing", Map.of())).isEqualTo(403);
  }

  private int statusOf(String dataset, Map<String, String> headers) {
    return org.assertj.core.api.Assertions.catchThrowableOfType(
            MateuForbiddenException.class, () -> pull(dataset, null, headers))
        .status();
  }

  @Test
  void aPullAnswersEveryRecordAsAListingRowWithoutTheFieldsTheCallerMayNotRead() {
    var page = pull("jobs", null, Map.of());
    assertThat(page)
        .containsEntry("more", false)
        .containsEntry("resetRequired", true)
        .containsEntry("versionField", "version");
    assertThat(list(page, "upserts")).hasSize(3);
    var first = list(page, "upserts").get(0);
    assertThat(first).containsEntry("id", J1).containsEntry("title", "Fix pump");
    assertThat(first).doesNotContainKey("internalNote");

    var asManager = pull("jobs", null, TestIdentities.headersWithRoles("manager"));
    assertThat(list(asManager, "upserts").get(0)).containsEntry("internalNote", "Owes us money");
  }

  @Test
  void anUnchangedDatasetAnswersNothingForItsCursor() {
    var first = pull("jobs", null, Map.of());
    var again = pull("jobs", (String) first.get("nextCursor"), Map.of());
    assertThat(list(again, "upserts")).isEmpty();
    assertThat(again).containsEntry("resetRequired", false).containsEntry("more", false);
    JOBS.get(J2).setTitle("Replace both filters");
    var changed = pull("jobs", (String) first.get("nextCursor"), Map.of());
    assertThat(list(changed, "upserts")).hasSize(3);
    assertThat(changed.get("nextCursor")).isNotEqualTo(first.get("nextCursor"));
  }

  @Test
  void anUpDatasetIsNotPulled() {
    assertThatThrownBy(() -> pull("readings", null, Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    assertThatThrownBy(() -> pull("nope", null, Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
  }

  // ------------------------------------------------------------------ push

  @Test
  void anUpdateIsAcceptedLaidOverTheStoredRecordAndBumpsTheVersion() {
    var answer =
        push(
            "jobs",
            change(
                J1,
                "update",
                Map.of("id", J1, "title", "Fix the pump", "customer", "Acme", "version", 3),
                Map.of("title", "Fix the pump"),
                3));
    assertThat(answer).containsEntry("result", "accepted").containsEntry("newVersion", 4);
    var stored = JOBS.get(J1);
    assertThat(stored.getTitle()).isEqualTo("Fix the pump");
    assertThat(stored.getVersion()).isEqualTo(4);
    // what the caller could not see or write keeps the stored value
    assertThat(stored.getInternalNote()).isEqualTo("Owes us money");
    assertThat(stored.getCreatedBy()).isEqualTo("ana");
  }

  @Test
  void fieldsTheCallerCouldNotWriteAreDropped() {
    var answer =
        push(
            "jobs",
            change(
                J1,
                "update",
                Map.of("id", J1, "title", "Fix pump"),
                Map.of("internalNote", "hacked", "createdBy", "mallory", "customer", "Initech"),
                3));
    assertThat(answer).containsEntry("result", "accepted");
    assertThat(JOBS.get(J1).getInternalNote()).isEqualTo("Owes us money");
    assertThat(JOBS.get(J1).getCreatedBy()).isEqualTo("ana");
    assertThat(JOBS.get(J1).getCustomer()).isEqualTo("Initech");
  }

  @Test
  void aChangeMadeFromAnOlderVersionIsAConflict() {
    var answer =
        push(
            "jobs",
            change(J1, "update", Map.of("id", J1, "title", "Mine"), Map.of("title", "Mine"), 1));
    assertThat(answer).containsEntry("result", "conflict").containsEntry("currentVersion", 3);
    @SuppressWarnings("unchecked")
    var current = (Map<String, Object>) answer.get("current");
    assertThat(current).containsEntry("title", "Fix pump").doesNotContainKey("internalNote");
    assertThat(JOBS.get(J1).getTitle()).isEqualTo("Fix pump");

    // CLIENT_WINS: the device re-sends its change based on the version the conflict answered
    var forced =
        push(
            "jobs",
            change(J1, "update", Map.of("id", J1, "title", "Mine"), Map.of("title", "Mine"), 3));
    assertThat(forced).containsEntry("result", "accepted");
    assertThat(JOBS.get(J1).getTitle()).isEqualTo("Mine");
  }

  @Test
  void anInvalidRecordIsRejectedWithItsFieldErrorsAndNeverReachesTheSource() {
    var key = "0190a8a8-0000-7000-8000-0000000000aa";
    var answer =
        push("jobs", change(key, "create", Map.of("id", key, "customer", "Acme"), null, null));
    assertThat(answer).containsEntry("result", "rejected");
    @SuppressWarnings("unchecked")
    var errors = (Map<String, String>) answer.get("fieldErrors");
    assertThat(errors).containsKey("title");
    assertThat(JOBS).doesNotContainKey(key);
  }

  @Test
  void aNumberItsFieldCannotHoldIsRejectedOnThatFieldAndNeverReachesTheSource() {
    var sent = Map.<String, Object>of("priority", 2147483648L);
    var answer = push("jobs", change(J1, "update", sent, sent, 3));
    assertThat(answer).containsEntry("result", "rejected");
    @SuppressWarnings("unchecked")
    var errors = (Map<String, String>) answer.get("fieldErrors");
    assertThat(errors)
        .containsEntry("priority", "Must be a whole number between -2147483648 and 2147483647");
    assertThat(JOBS.get(J1).getPriority()).isEqualTo(2);
  }

  @Test
  void aCreateKeepsTheDevicesKey() {
    var key = "0190a8a8-0000-7000-8000-0000000000bb";
    var answer =
        push(
            "jobs",
            change(
                key,
                "create",
                Map.of("id", key, "title", "New job", "status", "OPEN", "createdBy", "mallory"),
                null,
                null));
    assertThat(answer).containsEntry("result", "accepted");
    assertThat(JOBS.get(key).getTitle()).isEqualTo("New job");
    assertThat(JOBS.get(key).getStatus()).isEqualTo(OfflineFixtures.Status.OPEN);
    assertThat(JOBS.get(key).getCreatedBy()).isNull();
  }

  @Test
  void aDeleteRemovesTheRecord() {
    assertThat(push("jobs", change(J2, "delete", null, null, 0)))
        .containsEntry("result", "accepted");
    assertThat(JOBS).doesNotContainKey(J2);
  }

  @Test
  void aDownDatasetRefusesEveryPush() {
    assertThatThrownBy(
            () ->
                push("parts", change("p1", "update", Map.of("name", "x"), Map.of("name", "x"), 0)))
        .isInstanceOf(MateuForbiddenException.class);
  }

  @Test
  void aReplayedChangeIdAnswersTheFirstResultAndAppliesOnce() {
    var key = "0190a8a8-0000-7000-8000-0000000000cc";
    var change =
        change(key, "create", Map.of("id", key, "title", "Once", "status", "OPEN"), null, null);
    var headers = Map.of(IdempotencyKeys.HEADER, (String) change.get("changeId"));
    var first = push("jobs", change, Map.of(), headers);
    assertThat(first).containsEntry("result", "accepted");
    JOBS.get(key).setTitle("Changed on the server since");
    var replay = push("jobs", change, Map.of(), headers);
    assertThat(replay).isEqualTo(first);
    assertThat(JOBS.get(key).getTitle()).isEqualTo("Changed on the server since");
  }

  // ------------------------------------------------------------------ pack

  @Test
  @SuppressWarnings("unchecked")
  void thePackCarriesTheScreensAsTemplatesWithNoRealRecordValues() {
    var pack = data(run(OfflineActions.PACK, Map.of("route", "/jobs")), OfflineActions.PACK_KEY);
    assertThat(pack)
        .containsEntry("route", "/jobs")
        .containsEntry("dataset", "jobs")
        .containsEntry("templateId", OfflineTemplates.TEMPLATE_ID);
    assertThat(pack.get("list")).isNotNull();
    assertThat(pack.get("view")).isNotNull();
    assertThat(pack.get("edit")).isNotNull();
    assertThat(pack.get("create")).isNotNull();
    assertThat((List<String>) pack.get("offlineActions"))
        .contains("search", "view", "new", "create", "edit", "save", "delete");
    assertThat((List<String>) pack.get("searchable")).contains("title", "customer");
    assertThat((List<String>) pack.get("searchable")).doesNotContain("internalNote");
    assertThat((Map<String, String>) pack.get("fieldTypes"))
        .containsEntry("id", "string")
        .containsEntry("title", "string")
        .containsEntry("status", "enum")
        .containsEntry("priority", "integer")
        .containsEntry("version", "integerPrimitive")
        .doesNotContainKey("internalNote");
    var text = WireMapper.shared().valueToTree(pack).toString();
    assertThat(text)
        .contains(OfflineTemplates.TEMPLATE_ID)
        .doesNotContain("Fix pump")
        .doesNotContain("Acme")
        .doesNotContain("Owes us money")
        .doesNotContain(J1);
  }

  /** A record titled by one of its fields, the way the device has to title it too. */
  public static class TitledByReadings {
    String id;
    String workOrderId;
    String readings;

    @Override
    public String toString() {
      return readings != null ? readings : "New inspection";
    }
  }

  /** A record titled by a composition: no one field is its title. */
  public static class TitledByComposition {
    String id;
    String title;
    String customer;

    @Override
    public String toString() {
      return title + " · " + customer;
    }
  }

  @Test
  void thePackNamesTheFieldARecordIsTitledByOnlineWhenThereIsOne() {
    assertThat(OfflineActionRunner.titleFieldOf(TitledByReadings.class, "id", null))
        .isEqualTo("readings");
    assertThat(OfflineActionRunner.titleFieldOf(TitledByComposition.class, "id", null)).isNull();
    // lombok's / a record's generated toString is a field dump, never one field
    assertThat(OfflineActionRunner.titleFieldOf(OfflineFixtures.Job.class, "id", null)).isNull();
    assertThat(OfflineActionRunner.titleFieldOf(OfflineFixtures.Part.class, "id", null)).isNull();
    assertThat(OfflineActionRunner.titleFieldOf(null, "id", null)).isNull();
    // the jobs pack has none to name, so it names none
    var pack = data(run(OfflineActions.PACK, Map.of("route", "/jobs")), OfflineActions.PACK_KEY);
    assertThat(pack).doesNotContainKey("titleField");
  }

  @Test
  @SuppressWarnings("unchecked")
  void aFieldTheCallerMayNotReadIsNoFilterNorIndexOfTheListingOrThePack() {
    var anonymous =
        data(run(OfflineActions.PACK, Map.of("route", "/jobs")), OfflineActions.PACK_KEY);
    var filterIds =
        ((List<Map<String, Object>>) anonymous.get("filters"))
            .stream().map(f -> String.valueOf(f.get("fieldId"))).toList();
    assertThat(filterIds).contains("title").doesNotContain("internalNote");
    assertThat((List<String>) anonymous.get("indexFields")).doesNotContain("internalNote");
    assertThat(WireMapper.shared().valueToTree(anonymous.get("list")).toString())
        .doesNotContain("internalNote");
    // a manager may read it: the listing offers it as a filter (FieldAccess, per caller)
    var manager =
        data(
            run(
                OfflineActions.PACK,
                Map.of("route", "/jobs"),
                TestIdentities.headersWithRoles("manager")),
            OfflineActions.PACK_KEY);
    assertThat(
            ((List<Map<String, Object>>) manager.get("filters"))
                .stream().map(f -> String.valueOf(f.get("fieldId"))).toList())
        .contains("internalNote");
  }

  @Test
  @SuppressWarnings("unchecked")
  void aDownDatasetsPackOffersNoWrites() {
    var pack = data(run(OfflineActions.PACK, Map.of("route", "/parts")), OfflineActions.PACK_KEY);
    assertThat((List<String>) pack.get("offlineActions")).containsExactly("search", "view");
    assertThat((Map<String, String>) pack.get("fieldTypes"))
        .containsEntry("price", "numberPrimitive");
    assertThat(pack.get("create")).isNull();
    assertThat(pack.get("edit")).isNull();
  }

  @Test
  void aRouteThatIsNotOfflineHasNoPack() {
    var answer = run(OfflineActions.PACK, Map.of("route", "/nowhere"));
    assertThat(answer.messages())
        .anySatisfy(m -> assertThat(m.text()).contains("does not work offline"));
  }

  // ------------------------------------------------------------------ files (protocol.md §6)

  static Map<String, Object> ticket(String dataset, String field, Map<String, String> headers) {
    return data(
        run(
            OfflineActions.UPLOAD_TICKET,
            Map.of("dataset", dataset, "field", field, "count", 3),
            headers),
        OfflineActions.UPLOAD_TICKET_KEY);
  }

  @Test
  void aFileFieldOfAnUpDatasetGetsAnUploadTicketBoundToTheCaller() {
    var answer = ticket("inspections", "photo", Map.of());
    assertThat(answer)
        .containsEntry("uploadUrl", "/mateu/v3/upload")
        .containsEntry("accept", "image/*")
        .containsEntry("direct", false);
    assertThat(((Number) answer.get("maxBytes")).longValue()).isEqualTo(5_000_000L);
    var ticket = (String) answer.get("ticket");
    var anonymous = new io.mateu.core.testutil.FakeHttpRequest(RunActionRqDto.builder().build());
    var granted = io.mateu.core.infra.uploads.UploadTickets.verify(ticket, anonymous);
    assertThat(granted).isNotNull();
    assertThat(granted.fieldId()).isEqualTo("photo");
    assertThat(granted.multiple()).isTrue();
    // another caller cannot use it
    var manager =
        new io.mateu.core.testutil.FakeHttpRequest(RunActionRqDto.builder().build())
            .withHeader(TestIdentities.ROLES_HEADER, "manager");
    assertThat(io.mateu.core.infra.uploads.UploadTickets.verify(ticket, manager)).isNull();
  }

  @Test
  void anUploadTicketIsRefusedForAFieldThatHoldsNoFilesOrADatasetThatTakesNoChanges() {
    assertThatThrownBy(() -> ticket("inspections", "notes", Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    assertThatThrownBy(() -> ticket("parts", "name", Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    assertThatThrownBy(() -> ticket("nope", "photo", Map.of()))
        .isInstanceOf(MateuForbiddenException.class);
    var noStore =
        run(OfflineActions.UPLOAD_TICKET, Map.of("dataset", "inspections", "field", "sketch"));
    assertThat(noStore.messages())
        .anySatisfy(m -> assertThat(m.text()).isEqualTo("Files cannot be uploaded here."));
  }

  @Test
  void aPushWhoseFileFieldHoldsTheDevicesReferenceIsRejectedAndNeverReachesTheSource() {
    var record = new LinkedHashMap<String, Object>();
    record.put("id", "0190a8a8-0000-7000-8000-00000000aa01");
    record.put("notes", "Leak");
    record.put("photo", "mateu-local-file:abc?name=leak.jpg&type=image%2Fjpeg&size=3");
    var answer =
        push(
            "inspections",
            change("0190a8a8-0000-7000-8000-00000000aa01", "create", record, null, null));
    assertThat(answer)
        .containsEntry("result", "rejected")
        .containsEntry("fieldErrors", Map.of("photo", "This file has not been uploaded."));
    assertThat(OfflineFixtures.INSPECTIONS).isEmpty();
  }

  @Test
  void aPushWhoseFileFieldHoldsAStoredFileIsAccepted() {
    var record = new LinkedHashMap<String, Object>();
    record.put("id", "0190a8a8-0000-7000-8000-00000000aa02");
    record.put("notes", "Leak");
    record.put("photo", "mateu-file:f1?name=leak.jpg&type=image%2Fjpeg&size=3");
    var answer =
        push(
            "inspections",
            change("0190a8a8-0000-7000-8000-00000000aa02", "create", record, null, null));
    assertThat(answer).containsEntry("result", "accepted");
    assertThat(OfflineFixtures.INSPECTIONS)
        .extracting(OfflineFixtures.Inspection::photo)
        .containsExactly("mateu-file:f1?name=leak.jpg&type=image%2Fjpeg&size=3");
  }
}
