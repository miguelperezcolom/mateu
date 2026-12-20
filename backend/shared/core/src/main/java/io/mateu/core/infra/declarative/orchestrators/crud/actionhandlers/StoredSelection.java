package io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers;

import io.mateu.core.domain.RequestOverride;
import io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudAdapterHelper;
import io.mateu.core.infra.declarative.orchestrators.crud.FilteredAutoCrud;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The selection a crud's bulk action acts on, as the STORE has it.
 *
 * <p>The browser posts the selected rows whole ({@code crud_selected_items}). The server re-check
 * of a button's {@code enabledWhen} over {@code selection} and the {@code List<Row>} handed to the
 * method both read them: a row carrying a real id and values of the caller's choosing satisfied the
 * rule and reached the method as if it were the record. For a crud whose store finds a row by its
 * id ({@link FilteredAutoCrud}) each selected row is read again here, by the id it names, and the
 * stored row takes the posted one's place — as the caller may read it, the shape a listing sends. A
 * row the store does not have is not selected.
 *
 * <p>A listing with no store to ask (a hand-written {@code Listing}, a {@code Crud} over an
 * adapter) keeps the posted rows: its action must load what it acts on by id.
 */
final class StoredSelection {

  static final String KEY = "crud_selected_items";

  private StoredSelection() {}

  /** {@code httpRequest} with the selection read again from {@code orchestrator}'s store. */
  static HttpRequest apply(Object orchestrator, HttpRequest httpRequest) {
    if (!(orchestrator instanceof FilteredAutoCrud<?, ?> crud)
        || httpRequest == null
        || httpRequest.runActionRq() == null) {
      return httpRequest;
    }
    var rq = httpRequest.runActionRq();
    var idField = CrudAdapterHelper.getIdField(crud.rowClass());
    if (idField == null) {
      return httpRequest;
    }
    try {
      var state = reread(rq.componentState(), crud, idField, httpRequest);
      Map<String, Object> parameters = null;
      if (rq.parameters() != null
          && rq.parameters().get("initiatorState") instanceof Map<?, ?> initiator) {
        var stored = reread(asMap(initiator), crud, idField, httpRequest);
        if (stored != null) {
          parameters = new LinkedHashMap<>(rq.parameters());
          parameters.put("initiatorState", stored);
        }
      }
      if (state == null && parameters == null) {
        return httpRequest;
      }
      return RequestOverride.withRunActionRq(
          httpRequest, RequestOverride.copy(rq, state, parameters));
    } catch (UnsupportedOperationException noFindById) {
      return httpRequest; // a store that cannot find by id: the action must load its rows itself
    }
  }

  /** {@code state} with its selection read again; null when it carries none. */
  private static Map<String, Object> reread(
      Map<String, Object> state, FilteredAutoCrud<?, ?> crud, String idField, HttpRequest rq) {
    if (state == null || !(state.get(KEY) instanceof List<?> posted) || posted.isEmpty()) {
      return null;
    }
    var stored = new ArrayList<Object>();
    for (var row : posted) {
      if (!(row instanceof Map<?, ?> map) || map.get(idField) == null) {
        continue;
      }
      var found = crud.store().findById(String.valueOf(map.get(idField)));
      if (found != null && found.isPresent()) {
        var wire = new LinkedHashMap<>(asWire(DataMapper.mapPojo(found.get(), rq)));
        // what the client keeps beside the row's own values (its position, its marks)
        map.forEach(
            (key, value) -> {
              if (String.valueOf(key).startsWith("_")) {
                wire.put(String.valueOf(key), value);
              }
            });
        stored.add(wire);
      }
    }
    var out = new LinkedHashMap<>(state);
    out.put(KEY, stored);
    return out;
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asMap(Map<?, ?> map) {
    return (Map<String, Object>) map;
  }

  private static final com.fasterxml.jackson.databind.ObjectMapper FALLBACK_MAPPER =
      new com.fasterxml.jackson.databind.ObjectMapper()
          .findAndRegisterModules()
          .disable(com.fasterxml.jackson.databind.SerializationFeature.FAIL_ON_EMPTY_BEANS)
          .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  /** The row as it travels: what the browser would have posted back, had it not been touched. */
  @SuppressWarnings("unchecked")
  private static Map<String, Object> asWire(Map<String, Object> row) {
    com.fasterxml.jackson.databind.ObjectMapper mapper = null;
    try {
      if (io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
        mapper =
            io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
                com.fasterxml.jackson.databind.ObjectMapper.class);
      }
    } catch (RuntimeException noBean) {
      // no ObjectMapper in the container: Mateu's own
    }
    return (mapper != null ? mapper : FALLBACK_MAPPER).convertValue(row, Map.class);
  }
}
