package io.mateu.apptemplates.common.backend;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The Java mirror of ONE contract resource (design/app-templates.md §4.4). The screens only talk to
 * ports; a port is answered by the in-memory backend, by the HTTP adapter (any backend that
 * implements binding v1) or by your own adapter bean.
 */
public interface ResourcePort<T> {

  /** The contract resource name (the URL segment). */
  String name();

  Class<T> type();

  PageResult<T> list(Query query);

  Optional<T> get(String key, Map<String, String> params);

  default Optional<T> get(String key) {
    return get(key, Map.of());
  }

  T create(T item);

  T update(String key, T item, Map<String, String> params);

  default T update(String key, T item) {
    return update(key, item, Map.of());
  }

  void delete(String key);

  /** An action on one record: {@code POST /{resource}/{key}/actions/{action}}. */
  ActionResult act(String key, String action, Map<String, Object> input, Map<String, String> params);

  default ActionResult act(String key, String action) {
    return act(key, action, Map.of(), Map.of());
  }

  /** An action on the checked rows, answered per id: {@code POST /{resource}/actions/{action}}. */
  BatchResult actOnSelection(List<String> keys, String action, Map<String, Object> input);

  /** An action on no rows: {@code POST /{resource}/actions/{action}} without ids. */
  ActionResult actOnCollection(String action, Map<String, Object> input);

  /** A read-only sub-collection: {@code GET /{resource}/{key}/{child}}. */
  <C> PageResult<C> children(String key, String child, Class<C> type, int page, int size);
}
