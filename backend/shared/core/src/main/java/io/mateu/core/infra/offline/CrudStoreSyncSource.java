package io.mateu.core.infra.offline;

import io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields;
import io.mateu.core.infra.declarative.orchestrators.crud.OptimisticLock;
import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.offline.PushOutcome;
import io.mateu.uidl.offline.RecordChange;
import io.mateu.uidl.offline.SyncPage;
import io.mateu.uidl.offline.SyncSource;
import java.lang.reflect.Field;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.function.Predicate;

/**
 * A {@link SyncSource} over a {@link CrudStore} — zero code for the simple case:
 *
 * <ul>
 *   <li><b>pull</b> answers the whole {@code findAll()} as one page the device REPLACES its copy
 *       with ({@code resetRequired}), keyed by a hash of the content: a device whose cursor is that
 *       hash is answered "unchanged" with nothing. Fine for reference data up to a few thousand
 *       records; override {@code pull} for deltas.
 *   <li><b>push</b> stores a create, lays an update's changed fields over the stored record (the
 *       fields the device could not write keep the stored values) and deletes — with the
 *       {@code @Version} check: a change made from an older version than the stored one answers a
 *       {@link PushOutcome.Conflict}. A device whose policy is {@code CLIENT_WINS} re-sends its
 *       change based on the version the conflict answered, which then passes.
 * </ul>
 *
 * <pre>{@code
 * @OfflineDataset(name = "work-orders", direction = SyncDirection.BOTH)
 * @Service
 * public class WorkOrdersSync extends CrudStoreSyncSource<WorkOrder> {
 *   public WorkOrdersSync() { super(WorkOrder.class, WorkOrderStore.INSTANCE); }
 * }
 * }</pre>
 *
 * @param <T> the record type
 */
@Experimental("offline sync (3.x)")
public class CrudStoreSyncSource<T extends Identifiable> implements SyncSource<T> {

  /** The text a change to a record that is no longer there is rejected with. */
  public static final String GONE = "This record no longer exists.";

  /** The text a create of a key that is already stored is rejected with. */
  public static final String EXISTS = "A record with this key already exists.";

  private final Class<T> type;
  private final CrudStore<T> store;

  public CrudStoreSyncSource(Class<T> type, CrudStore<T> store) {
    this.type = type;
    this.store = store;
  }

  /** The store it reads and writes. */
  public CrudStore<T> store() {
    return store;
  }

  @Override
  public Class<T> type() {
    return type;
  }

  @Override
  @SuppressWarnings("unchecked")
  public SyncPage<T> pull(String cursor, int limit, HttpRequest httpRequest) {
    var all = store.findAll();
    if (httpRequest.getAttribute(OfflineActionRunner.SENT) instanceof Predicate<?> sent) {
      all = all.stream().filter((Predicate<Object>) sent).toList();
    }
    var hash = contentHash(all, httpRequest);
    if (hash.equals(cursor)) {
      return SyncPage.unchanged(cursor);
    }
    return SyncPage.full(all, hash);
  }

  @Override
  public PushOutcome push(RecordChange<T> change, HttpRequest httpRequest) {
    var stored = change.key() == null ? null : store.findById(change.key()).orElse(null);
    var versionField = OptimisticLock.versionField(type).orElse(null);
    switch (change.op()) {
      case CREATE -> {
        if (stored != null) {
          return PushOutcome.rejected(EXISTS);
        }
        return saved(change.record(), versionField);
      }
      case DELETE -> {
        if (stored == null) {
          return PushOutcome.accepted(null, null); // already gone: the device's wish holds
        }
        if (isStale(stored, versionField, change.baseVersion(), httpRequest)) {
          return PushOutcome.conflict(stored, versionOf(stored, versionField));
        }
        store.deleteAllById(List.of(change.key()));
        return PushOutcome.accepted(null, null);
      }
      default -> {
        if (stored == null) {
          return PushOutcome.rejected(GONE);
        }
        if (isStale(stored, versionField, change.baseVersion(), httpRequest)) {
          return PushOutcome.conflict(stored, versionOf(stored, versionField));
        }
        var posted = new LinkedHashMap<String, Object>(change.changedFields());
        if (versionField != null) {
          if (OptimisticLock.isStoreManaged(versionField)) {
            // the provider increments it: the record is saved with the version it was read with
            posted.remove(versionField.getName());
          } else {
            posted.put(
                versionField.getName(), nextVersion(versionOf(stored, versionField), versionField));
          }
        }
        var idField = ClientWritableFields.declaredIdOf(type);
        var entity =
            ClientWritableFields.entityFor(
                type, posted, stored, idField != null ? idField : "id", false, httpRequest);
        return saved(entity, versionField);
      }
    }
  }

  /**
   * Saves {@code entity} and answers it with its version. A store-managed one is read back: the
   * provider may move the version on a copy of its own, leaving what was handed to it as it was.
   */
  private PushOutcome saved(T entity, Field versionField) {
    var id = store.save(entity);
    var kept = entity;
    if (versionField != null && OptimisticLock.isStoreManaged(versionField) && id != null) {
      kept = store.findById(id).orElse(entity);
    }
    return PushOutcome.accepted(versionOf(kept, versionField), kept);
  }

  private static boolean isStale(
      Object stored, Field versionField, Object baseVersion, HttpRequest httpRequest) {
    if (versionField == null || baseVersion == null) {
      return false;
    }
    var current = versionOf(stored, versionField);
    if (current == null) {
      return false;
    }
    if (current instanceof Number a && baseVersion instanceof Number b) {
      return a.longValue() > b.longValue();
    }
    return !String.valueOf(current).equals(String.valueOf(baseVersion));
  }

  static Object versionOf(Object record, Field versionField) {
    if (record == null || versionField == null) {
      return null;
    }
    try {
      versionField.setAccessible(true);
      return versionField.get(record);
    } catch (IllegalAccessException | RuntimeException e) {
      return null;
    }
  }

  private static Object nextVersion(Object current, Field versionField) {
    long value = current instanceof Number number ? number.longValue() + 1 : 1;
    var fieldType = versionField.getType();
    if (fieldType == int.class || fieldType == Integer.class) {
      return (int) value;
    }
    return value;
  }

  /**
   * A hash of what the device's user may read of every record, as it is sent: the cursor of a full
   * page. A change in what they may not read, which a hash would let them guess, is none for them.
   */
  String contentHash(List<T> records, HttpRequest httpRequest) {
    var text = new StringBuilder();
    for (T record : records) {
      var row =
          DataMapper.readableValue(OfflineActionRunner.rowOf(record, httpRequest), httpRequest);
      com.fasterxml.jackson.databind.JsonNode said =
          io.mateu.core.infra.WireMapper.shared().valueToTree(row);
      text.append(said).append('\n');
    }
    return OfflineDatasets.sha256(text.toString());
  }
}
