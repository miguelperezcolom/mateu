package io.mateu.apptemplates.common.backend;

import io.mateu.uidl.data.Direction;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.lang.reflect.RecordComponent;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Any {@link ResourcePort} as the {@link CrudStore} an {@code AutoCrud} needs: search, filters,
 * sort and paging go to the port (and, over HTTP, to the backend) instead of being done in memory.
 */
public class PortCrudStore<T extends Identifiable> implements CrudStore<T> {

  private final ResourcePort<T> port;
  private final Map<String, String> params;

  public PortCrudStore(ResourcePort<T> port) {
    this(port, Map.of());
  }

  public PortCrudStore(ResourcePort<T> port, Map<String, String> params) {
    this.port = port;
    this.params = Map.copyOf(params);
  }

  public ResourcePort<T> port() {
    return port;
  }

  @Override
  public Optional<T> findById(String id) {
    return port.get(id, params);
  }

  @Override
  public String save(T entity) {
    var id = entity.id();
    if (id == null || id.isBlank() || port.get(id, params).isEmpty()) {
      return port.create(entity).id();
    }
    return port.update(id, entity, params).id();
  }

  @Override
  public List<T> findAll() {
    return port.list(Query.all().withParams(params)).items();
  }

  @Override
  public void deleteAllById(List<String> selectedIds) {
    selectedIds.forEach(port::delete);
  }

  @Override
  public Page<T> find(String searchText, T filters, Pageable pageable) {
    var size = pageable != null && pageable.size() > 0 ? pageable.size() : Query.DEFAULT_SIZE;
    var page = pageable != null ? pageable.page() : 0;
    String sort = null;
    var descending = false;
    if (pageable != null && pageable.sort() != null && !pageable.sort().isEmpty()) {
      sort = pageable.sort().get(0).field();
      descending = pageable.sort().get(0).direction() == Direction.descending;
    }
    var result =
        port.list(new Query(searchText, page, size, sort, descending, filtersOf(filters), params));
    return new Page<>("", size, page, result.total(), result.items());
  }

  /** The non-blank components of a filters record, as binding v1 query parameters. */
  static Map<String, String> filtersOf(Object filters) {
    var out = new LinkedHashMap<String, String>();
    if (filters == null || !filters.getClass().isRecord()) {
      return out;
    }
    for (RecordComponent c : filters.getClass().getRecordComponents()) {
      try {
        var value = c.getAccessor().invoke(filters);
        var text = asParam(value);
        if (text != null && !text.isBlank()) {
          out.put(c.getName(), text);
        }
      } catch (ReflectiveOperationException e) {
        throw new IllegalStateException(e);
      }
    }
    return out;
  }

  static String asParam(Object value) {
    if (value == null) {
      return null;
    }
    if (value instanceof Collection<?> values) {
      return String.join(",", values.stream().map(String::valueOf).toList());
    }
    if (value instanceof Boolean b) {
      return b ? "true" : null; // an unticked filter box filters nothing
    }
    if (value instanceof Number n && n.doubleValue() == 0) {
      return null; // a primitive filter left at 0 filters nothing
    }
    return String.valueOf(value);
  }
}
