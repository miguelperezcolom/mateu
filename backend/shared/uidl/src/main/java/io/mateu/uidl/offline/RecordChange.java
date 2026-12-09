package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.time.Instant;
import java.util.Map;
import lombok.Builder;

/**
 * One change a device made to a record of a dataset, as it reaches the {@link SyncSource}: the
 * record's key, what it does, the record as the device has it (null for a delete), the fields it
 * changed (an update), the version the change was made from, when and its id ({@code changeId},
 * also the request's idempotency key). Fields the caller could not write online are already left
 * out of {@code record} and {@code changedFields}.
 */
@Experimental("offline sync (3.x)")
@Builder
public record RecordChange<T>(
    String key,
    ChangeOp op,
    T record,
    Map<String, Object> changedFields,
    Object baseVersion,
    Instant madeAt,
    String changeId) {

  public RecordChange {
    // a field the device cleared travels as an explicit null, which Map.copyOf would refuse
    changedFields =
        changedFields != null
            ? java.util.Collections.unmodifiableMap(new java.util.LinkedHashMap<>(changedFields))
            : Map.of();
  }
}
