package io.mateu.core.infra.offline;

import io.mateu.core.application.runaction.RestSourceCalls;
import io.mateu.core.infra.idempotency.IdempotencyKeys;
import io.mateu.uidl.UserFacingException;
import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.offline.ChangeOp;
import io.mateu.uidl.offline.PushOutcome;
import io.mateu.uidl.offline.RecordChange;
import io.mateu.uidl.offline.RestBinding;
import io.mateu.uidl.offline.SyncPage;
import io.mateu.uidl.offline.SyncSource;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * An offline dataset served by REST sources of the catalogue — a definition-only YAML page's data
 * (design/offline/protocol.md §7). Pull calls {@code list} page after page and answers the whole
 * set (the device replaces its copy, the cursor is a hash of it); push calls {@code create} /
 * {@code update} / {@code delete} with the record as the state their templates read. Records are
 * maps in the endpoint's shape. No version: the last write wins.
 */
@Slf4j
@Experimental("offline sync (3.x)")
public class RestSourceSyncSource implements SyncSource<Map<String, Object>> {

  /** The most records one call of {@code list} is asked for. */
  static final int PAGE_SIZE = 1000;

  /** The most calls of {@code list} one pull makes (a source whose total never ends). */
  static final int MAX_CALLS = 100;

  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private final String dataset;
  private final RestBinding binding;
  private final String keyField;
  private final int maxRecords;
  private volatile Long lastCount;

  public RestSourceSyncSource(
      String dataset, RestBinding binding, String keyField, int maxRecords) {
    this.dataset = dataset;
    this.binding = binding;
    this.keyField = keyField == null || keyField.isBlank() ? "id" : keyField;
    this.maxRecords = maxRecords > 0 ? maxRecords : 10000;
  }

  /** The sources serving it. */
  public RestBinding binding() {
    return binding;
  }

  /** The record's key field. */
  public String keyField() {
    return keyField;
  }

  @Override
  @SuppressWarnings({"unchecked", "rawtypes"})
  public Class<Map<String, Object>> type() {
    return (Class) Map.class;
  }

  @Override
  public Long estimate(HttpRequest httpRequest) {
    return lastCount;
  }

  // ---------------------------------------------------------------------------------- pull

  @Override
  public SyncPage<Map<String, Object>> pull(String cursor, int limit, HttpRequest httpRequest) {
    var entry = RestSourceCalls.entry(binding.list()).orElse(null);
    var itemsPath = entry == null || entry.source() == null ? null : entry.source().itemsPath();
    var totalPath = entry == null ? null : entry.totalPath();
    int size = Math.min(PAGE_SIZE, maxRecords);
    var records = new ArrayList<Map<String, Object>>();
    long received = 0;
    for (int page = 0; page < MAX_CALLS && records.size() < maxRecords; page++) {
      var state = new LinkedHashMap<String, Object>();
      state.put("page", page);
      state.put("size", size);
      state.put("searchText", "");
      state.put("sort", List.of());
      Object answer;
      try {
        answer = RestSourceCalls.call(binding.list(), state, httpRequest);
      } catch (RestSourceCalls.Failure failure) {
        throw unreachable(failure);
      }
      var items = at(answer, itemsPath);
      if (!(items instanceof List<?> list) || list.isEmpty()) {
        break;
      }
      received += list.size();
      for (var item : list) {
        if (item instanceof Map<?, ?> map) {
          var row = new TreeMap<String, Object>();
          map.forEach((k, v) -> row.put(String.valueOf(k), v));
          if (row.get(keyField) == null) {
            if (WARNED.add(dataset + ":nokey")) {
              log.warn(
                  "Offline dataset {}: an item of {} has no {} (its key): skipped",
                  dataset,
                  binding.list(),
                  keyField);
            }
            continue;
          }
          records.add(row);
        }
      }
      var total = totalPath == null || totalPath.isBlank() ? null : at(answer, totalPath);
      // a service may answer fewer than asked for: the total says whether more remain
      if (!(total instanceof Number n) || received >= n.longValue()) {
        break;
      }
    }
    if (records.size() > maxRecords) {
      records.subList(maxRecords, records.size()).clear();
    }
    lastCount = (long) records.size();
    var hash = OfflineDatasets.sha256(records.toString());
    if (hash.equals(cursor)) {
      return SyncPage.unchanged(cursor);
    }
    return SyncPage.full(records, hash);
  }

  // ---------------------------------------------------------------------------------- push

  @Override
  public PushOutcome push(RecordChange<Map<String, Object>> change, HttpRequest httpRequest) {
    var name =
        switch (change.op()) {
          case CREATE -> binding.create();
          case UPDATE -> binding.update();
          case DELETE -> binding.delete();
        };
    if (name == null) {
      // the runner refuses an op the binding does not serve before reaching here
      return PushOutcome.rejected("This change cannot be made here.");
    }
    var state = new LinkedHashMap<String, Object>();
    if (change.record() != null) {
      state.putAll(change.record());
    }
    if (change.op() == ChangeOp.UPDATE && change.changedFields() != null) {
      state.putAll(change.changedFields());
    }
    state.put(keyField, change.key());
    Object answer;
    try {
      answer = RestSourceCalls.call(name, state, httpRequest);
    } catch (RestSourceCalls.Failure failure) {
      if (failure.status() == 404) {
        return change.op() == ChangeOp.DELETE
            ? PushOutcome.accepted(null, null)
            : PushOutcome.rejected(CrudStoreSyncSource.GONE);
      }
      if (failure.status() >= 400 && failure.status() < 500) {
        return PushOutcome.rejected(
            failure.detail() != null
                ? failure.detail()
                : "The service refused this change (HTTP " + failure.status() + ").");
      }
      throw unreachable(failure);
    }
    if (change.op() == ChangeOp.DELETE) {
      return PushOutcome.accepted(null, null);
    }
    var stored = new TreeMap<String, Object>(state);
    if (answer instanceof Map<?, ?> map) {
      map.forEach((k, v) -> stored.put(String.valueOf(k), v));
    }
    return PushOutcome.accepted(null, stored);
  }

  /**
   * The source did not answer (or answered 5xx): the device keeps the change and comes back — the
   * servers' busy refusal, which its transport reads as "wait".
   */
  private UserFacingException unreachable(RestSourceCalls.Failure failure) {
    log.warn(
        "Offline dataset {}: its REST source did not answer ({}): the device will retry",
        dataset,
        failure.status() == 0 ? "no answer" : "HTTP " + failure.status());
    return new UserFacingException(
        IdempotencyKeys.BUSY_TITLE,
        "The service behind this data is not answering. Try again later.");
  }

  /** The value at a dot path ({@code data.items}); a blank path is the value itself. */
  static Object at(Object value, String path) {
    if (path == null || path.isBlank()) {
      return value;
    }
    Object current = value;
    for (var part : path.split("\\.")) {
      if (!(current instanceof Map<?, ?> map)) {
        return null;
      }
      current = map.get(part);
    }
    return current;
  }

  /** Forgets the one-time warnings (tests). */
  static void reset() {
    WARNED.clear();
  }
}
