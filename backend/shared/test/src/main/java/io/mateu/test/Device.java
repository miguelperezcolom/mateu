package io.mateu.test;

import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Experimental;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * A simulated device of an app that works offline: it asks for the app's offline manifest and
 * packs, pulls datasets (following the cursor) and pushes the changes a user made offline, exactly
 * as the mobile app does over {@code /mateu/v3/sync} — so a test can check what a technician's
 * phone would hold and what the server does with what it sends.
 *
 * <pre>{@code
 * var phone = mateu.device(FieldApp.class);
 * assertEquals(15, phone.pull("work-orders").size());
 * var answer = phone.update("work-orders", id, Map.of("status", "DONE"), 3);
 * assertEquals("accepted", answer.get("result"));
 * }</pre>
 */
@Experimental("offline sync (3.x)")
public final class Device {

  private final MateuTest harness;
  private final Class<?> app;
  private final Identity identity;
  private final Map<String, String> cursors = new HashMap<>();
  private final Map<String, Map<String, Map<String, Object>>> copies = new HashMap<>();

  Device(MateuTest harness, Class<?> app, Identity identity) {
    this.harness = harness;
    this.app = app;
    this.identity = identity;
  }

  /**
   * The app's offline manifest for this device's caller: {@code datasets} and {@code routes}.
   *
   * @return the manifest, as the wire JSON
   */
  public Map<String, Object> manifest() {
    return call("_offline-manifest", Map.of(), Map.of(), "_offline_manifest");
  }

  /**
   * What the device caches for an offline screen: its templates, filters and actions.
   *
   * @param route the screen's route
   * @return the pack, as the wire JSON
   */
  public Map<String, Object> pack(String route) {
    return call("_offline-pack", Map.of("route", route), Map.of(), "_offline_pack");
  }

  /**
   * Pulls a dataset from where this device's last pull left it (the first time, everything),
   * following {@code more}; returns the records the pages answered.
   *
   * @param dataset the dataset's name
   * @return the records (each as a listing row)
   */
  @SuppressWarnings("unchecked")
  public List<Map<String, Object>> pull(String dataset) {
    var records = new ArrayList<Map<String, Object>>();
    for (int page = 0; page < 1000; page++) {
      var parameters = new HashMap<String, Object>();
      parameters.put("dataset", dataset);
      parameters.put("cursor", cursors.get(dataset));
      var answer = call("_offline-pull", parameters, Map.of(), "_offline_pull");
      var upserts = (List<Map<String, Object>>) answer.get("upserts");
      if (Boolean.TRUE.equals(answer.get("resetRequired"))) {
        copies.remove(dataset);
      }
      var copy = copies.computeIfAbsent(dataset, k -> new LinkedHashMap<>());
      if (upserts != null) {
        records.addAll(upserts);
        upserts.forEach(r -> copy.put(String.valueOf(r.get("id")), r));
      }
      var next = (String) answer.get("nextCursor");
      var moved = next != null && !next.equals(cursors.get(dataset));
      if (next != null) {
        cursors.put(dataset, next);
      }
      if (!Boolean.TRUE.equals(answer.get("more")) || !moved) {
        break;
      }
    }
    return records;
  }

  /**
   * Sends one change made offline and returns the server's answer: {@code result} {@code accepted}
   * (with {@code newVersion}, {@code stored}), {@code rejected} ({@code message}, {@code
   * fieldErrors}) or {@code conflict} ({@code current}, {@code currentVersion}).
   *
   * @param dataset the dataset
   * @param op {@code create}, {@code update} or {@code delete}
   * @param key the record's key
   * @param record the record as the device has it (null for a delete)
   * @param changedFields the fields the user changed (an update)
   * @param baseVersion the version the change was made from
   * @param changeId the change's id, also its idempotency key (a repeat answers the first result)
   * @return the answer, as the wire JSON
   */
  public Map<String, Object> push(
      String dataset,
      String op,
      String key,
      Map<String, Object> record,
      Map<String, Object> changedFields,
      Object baseVersion,
      String changeId) {
    var change = new LinkedHashMap<String, Object>();
    change.put("key", key);
    change.put("op", op);
    change.put("record", record);
    change.put("changedFields", changedFields);
    change.put("baseVersion", baseVersion);
    change.put("madeAt", java.time.Instant.now().toString());
    change.put("changeId", changeId);
    var parameters = new HashMap<String, Object>();
    parameters.put("dataset", dataset);
    parameters.put("change", change);
    return call("_offline-push", parameters, Map.of("Idempotency-Key", changeId), "_offline_push");
  }

  /**
   * Creates a record offline (a new key, as the device makes one).
   *
   * @param dataset the dataset
   * @param record the record's fields
   * @return the answer
   */
  public Map<String, Object> create(String dataset, Map<String, Object> record) {
    var key = UUID.randomUUID().toString();
    var withKey = new LinkedHashMap<>(record);
    withKey.put("id", key);
    return push(dataset, "create", key, withKey, null, null, newChangeId());
  }

  /**
   * The device's copy of a dataset: what its pulls left, by key.
   *
   * @param dataset the dataset
   * @return the records
   */
  public Map<String, Map<String, Object>> copy(String dataset) {
    return copies.getOrDefault(dataset, Map.of());
  }

  /**
   * Updates a record offline: the device sends its copy of the record (from the last pull) with the
   * changes laid over it.
   *
   * @param dataset the dataset
   * @param key the record's key
   * @param changedFields what the user changed
   * @param baseVersion the version the device holds
   * @return the answer
   */
  public Map<String, Object> update(
      String dataset, String key, Map<String, Object> changedFields, Object baseVersion) {
    var record = new LinkedHashMap<String, Object>(copy(dataset).getOrDefault(key, Map.of()));
    record.putAll(changedFields);
    record.put("id", key);
    return push(dataset, "update", key, record, changedFields, baseVersion, newChangeId());
  }

  /**
   * Deletes a record offline.
   *
   * @param dataset the dataset
   * @param key the record's key
   * @param baseVersion the version the device holds
   * @return the answer
   */
  public Map<String, Object> delete(String dataset, String key, Object baseVersion) {
    return push(dataset, "delete", key, null, null, baseVersion, newChangeId());
  }

  /**
   * Asks, as the device does at sync time, the upload ticket of one of a dataset's file fields
   * (design/offline/protocol.md §6).
   *
   * @param dataset the dataset
   * @param field one of its {@code fileFields}
   * @param count how many files the device will send with it
   * @return {@code uploadUrl}, {@code ticket}, {@code maxBytes}, {@code accept}, {@code direct}
   */
  public Map<String, Object> uploadTicket(String dataset, String field, int count) {
    var parameters = new HashMap<String, Object>();
    parameters.put("dataset", dataset);
    parameters.put("field", field);
    parameters.put("count", count);
    return call("_offline-upload-ticket", parameters, Map.of(), "_offline_upload_ticket");
  }

  private static String newChangeId() {
    return "chg-" + UUID.randomUUID();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> call(
      String actionId, Map<String, Object> parameters, Map<String, String> headers, String key) {
    var rq =
        RunActionRqDto.builder()
            .route("")
            .consumedRoute("")
            .serverSideType(app.getName())
            .actionId(actionId)
            .initiatorComponentId("app")
            .componentState(Map.of())
            .parameters(parameters)
            .build();
    var answers = harness.exchangeAll(rq, identity, headers);
    if (answers.isEmpty()) {
      throw new AssertionError("Mateu answered nothing to " + actionId);
    }
    var answer = answers.get(0);
    var fragments = (List<Map<String, Object>>) answer.get("fragments");
    if (fragments == null || fragments.isEmpty()) {
      throw new AssertionError(actionId + " was refused: " + answer.get("messages"));
    }
    var data = (Map<String, Object>) fragments.get(0).get("data");
    return data == null ? Map.of() : (Map<String, Object>) data.get(key);
  }
}
