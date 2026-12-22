package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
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

  private static List<Edit> fromKey(HttpRequest httpRequest, String key) {
    var rq = httpRequest == null ? null : httpRequest.runActionRq();
    if (rq == null) {
      return List.of();
    }
    Object raw = rq.componentState() == null ? null : rq.componentState().get(key);
    if (raw == null
        && rq.parameters() != null
        && rq.parameters().get("initiatorState") instanceof Map<?, ?> initiator) {
      raw = initiator.get(key);
    }
    return editsOf(raw);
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
