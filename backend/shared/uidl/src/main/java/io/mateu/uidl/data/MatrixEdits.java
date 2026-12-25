package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The batch edits of a {@link MatrixGrid} ({@code editMode = batch}), as the page's Save carries
 * them in {@code <gridId>_edits} ({@code rowId → columnId → value}): one {@link Edit} per edited
 * cell, the value as typed (already checked by the cell's {@link MatrixEditor}). The server checks
 * them again before writing — the browser is not trusted.
 *
 * <p>A grid with {@link MatrixLayer}s keeps the edits of each layer under {@code
 * <gridId>_edits_<layerId>} (same shape): read one layer with {@link #from(HttpRequest, String,
 * String)}.
 *
 * <p>The edits stay on the page after a save until the page knows they were stored: return {@link
 * #accepted(HttpRequest, String)} with the save's answer. Without it only the cells the answer
 * draws with the value sent are known to be stored; the others (another date window, a save that
 * answers just a message) are sent again with the next save, over what somebody else may have saved
 * meanwhile.
 */
@Experimental("matrix grid wave 2 (since 3.0)")
public final class MatrixEdits {

  /** One edited cell. */
  public record Edit(String rowId, String columnId, String value) {}

  private MatrixEdits() {}

  /** The state key the edits of grid {@code gridId} travel under. */
  public static String stateKey(String gridId) {
    return gridId + "_edits";
  }

  /**
   * The state key the edits of layer {@code layerId} of grid {@code gridId} travel under: {@code
   * <gridId>_edits_<layerId>} ({@link #stateKey(String)} when {@code layerId} is blank).
   */
  public static String stateKey(String gridId, String layerId) {
    return layerId == null || layerId.isBlank()
        ? stateKey(gridId)
        : stateKey(gridId) + "_" + layerId;
  }

  public static List<Edit> from(HttpRequest httpRequest, String gridId) {
    return fromKey(httpRequest, stateKey(gridId));
  }

  /** The batch edits of one layer of a layered grid. */
  public static List<Edit> from(HttpRequest httpRequest, String gridId, String layerId) {
    return fromKey(httpRequest, stateKey(gridId, layerId));
  }

  /**
   * Says that every edit of grid {@code gridId} this request carried is stored, in all its layers
   * and date windows: return it with the save's answer ({@code List.of(this,
   * MatrixEdits.accepted(rq, "stock"), Message.success("Saved"))}). A cell the user edited again
   * meanwhile stays pending.
   */
  public static UICommand accepted(HttpRequest httpRequest, String gridId) {
    var plain = stateKey(gridId);
    var keys = new java.util.LinkedHashSet<String>();
    for (var state : statesOf(httpRequest)) {
      for (var key : state.keySet()) {
        if (key instanceof String name && (name.equals(plain) || name.startsWith(plain + "_"))) {
          keys.add(name);
        }
      }
    }
    var edits = new LinkedHashMap<String, Object>();
    keys.forEach(key -> put(edits, key, fromKey(httpRequest, key)));
    return command(edits);
  }

  /**
   * Says that only {@code stored} is: some of the edits read with {@link #from(HttpRequest, String,
   * String)} for the same grid and layer ({@code layerId} is {@code null} in a grid without
   * layers). The others stay pending on the page, for the user to correct.
   */
  public static UICommand accepted(String gridId, String layerId, Collection<Edit> stored) {
    var edits = new LinkedHashMap<String, Object>();
    put(edits, stateKey(gridId, layerId), stored);
    return command(edits);
  }

  private static UICommand command(Map<String, Object> edits) {
    return new UICommand(UICommandType.MatrixEditsAccepted, Map.of("edits", edits));
  }

  private static void put(Map<String, Object> edits, String key, Collection<Edit> stored) {
    var rows = new LinkedHashMap<String, Map<String, String>>();
    for (var edit : stored) {
      rows.computeIfAbsent(edit.rowId(), row -> new LinkedHashMap<>())
          .put(edit.columnId(), edit.value());
    }
    if (!rows.isEmpty()) {
      edits.put(key, rows);
    }
  }

  /** Where a request may carry edits: the component's state, else that of the form it came from. */
  private static List<Map<?, ?>> statesOf(HttpRequest httpRequest) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    var states = new ArrayList<Map<?, ?>>();
    if (rq != null && rq.componentState() != null) {
      states.add(rq.componentState());
    }
    if (rq != null
        && rq.parameters() != null
        && rq.parameters().get("initiatorState") instanceof Map<?, ?> initiator) {
      states.add(initiator);
    }
    return states;
  }

  private static List<Edit> fromKey(HttpRequest httpRequest, String key) {
    for (var state : statesOf(httpRequest)) {
      if (state.get(key) != null) {
        return editsOf(state.get(key));
      }
    }
    return List.of();
  }

  /** Reads an edits value ({@code {rowId: {columnId: value}}}) into edits. */
  public static List<Edit> editsOf(Object raw) {
    var out = new ArrayList<Edit>();
    if (raw instanceof Map<?, ?> rows) {
      for (var row : rows.entrySet()) {
        if (row.getKey() != null && row.getValue() instanceof Map<?, ?> columns) {
          for (var column : columns.entrySet()) {
            if (column.getKey() != null) {
              out.add(
                  new Edit(
                      String.valueOf(row.getKey()),
                      String.valueOf(column.getKey()),
                      column.getValue() == null ? "" : String.valueOf(column.getValue())));
            }
          }
        }
      }
    }
    return out;
  }
}
