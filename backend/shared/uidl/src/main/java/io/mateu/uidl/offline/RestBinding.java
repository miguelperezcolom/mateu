package io.mateu.uidl.offline;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import lombok.Builder;

/**
 * A dataset served by REST sources of the catalogue ({@code sources.yaml}) instead of a {@link
 * SyncSource}: what a definition-only YAML page reads and writes, taken offline. The server pulls
 * {@code list} itself and applies a device's changes through {@code create} / {@code update} /
 * {@code delete}; the device answers the page's calls of these sources from its copy while it has
 * no connection (design/offline/protocol.md §7).
 *
 * @param list the source of the collection (required)
 * @param record the source of one record ({@code ${state.<key>}} in its url); null = none
 * @param create the source that creates a record; null = no create offline
 * @param update the source that updates a record; null = no edit offline
 * @param delete the source that deletes a record; null = no delete offline
 * @param searchable the fields free text searches on the device (empty = every field)
 */
@Experimental("offline sync (3.x)")
@Builder
public record RestBinding(
    String list,
    String record,
    String create,
    String update,
    String delete,
    List<String> searchable) {

  public RestBinding {
    list = blankToNull(list);
    record = blankToNull(record);
    create = blankToNull(create);
    update = blankToNull(update);
    delete = blankToNull(delete);
    searchable = searchable != null ? List.copyOf(searchable) : List.of();
  }

  /** The source names it uses, in role order (list, record, create, update, delete). */
  public List<String> sourceNames() {
    var out = new java.util.ArrayList<String>();
    for (var name : new String[] {list, record, create, update, delete}) {
      if (name != null) {
        out.add(name);
      }
    }
    return out;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
