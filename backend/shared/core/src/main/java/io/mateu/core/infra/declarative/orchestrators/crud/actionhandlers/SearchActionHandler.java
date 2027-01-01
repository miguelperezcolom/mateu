package io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers;

import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.data.Data;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.Sort;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.IdSetFilter;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.util.List;
import java.util.Map;

public class SearchActionHandler implements CrudOrchestratorActionHandler {
  @Override
  public boolean supports(String actionId, HttpRequest httpRequest) {
    return "search".equals(actionId);
  }

  @Override
  @SuppressWarnings({"unchecked", "rawtypes"})
  public Object handleAction(String actionId, HttpRequest httpRequest, Crud orchestrator) {
    String searchText = (String) httpRequest.runActionRq().componentState().get("searchText");
    Pageable pageable =
        new Pageable(
            toInt(httpRequest.runActionRq().componentState().get("page"), 0),
            // no size asked: the listing's declared default page size, else 20
            toInt(
                httpRequest.runActionRq().componentState().get("size"),
                declaredOr20(
                    io.mateu.core.infra.declarative.orchestrators.crud.CrudPageSize.of(
                        orchestrator))),
            toSorts(httpRequest.runActionRq().componentState().get("sort")));
    if (searchText == null) {
      searchText = "";
    }
    // The filter values only travel inside the component state. Ranges and multi-selects can't
    // live in the entity-shaped example object, so they are split out as criteria FIRST and the
    // example is hydrated from the remaining state (hydrating a list into an enum field, or
    // leaving <field>_from keys around, would break it).
    var extracted =
        io.mateu.core.infra.declarative.orchestrators.crud.FilterCriteriaBuilder.extract(
            orchestrator.filtersClass(), httpRequest.runActionRq().componentState());
    // a filter is a READ: what the caller may not read was taken out before the search ran
    // (ListingQueryGuard); a field they may read but not write still filters
    Object filters =
        io.mateu.core.domain.FieldAccess.asServer(
            () ->
                MateuInstanceFactory.newInstance(
                    orchestrator.filtersClass(),
                    io.mateu.uidl.interfaces.FilterStateAssembler.assemble(
                        orchestrator.filtersClass(), extracted.exampleState()),
                    httpRequest));
    // ?ids=… — the framework's id-set filter, on every listing without declaring it
    var ids = IdSetFilter.from(httpRequest.runActionRq().componentState());
    var request =
        new io.mateu.uidl.data.SearchRequest(
            searchText, filters, extracted.criteria(), pageable, ids);
    var found = orchestrator.search(request, httpRequest);
    // the rows' @Lookup labels come from the listing's label supplier (DataMapper.withLookupLabels)
    httpRequest.setAttribute(
        io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper.SEARCHED_LISTING, orchestrator);
    if (!ids.isEmpty() && found instanceof ListingData<?> listing) {
      // a hand-written search that did not honour request.ids() still shows only those rows
      found = IdSetFilter.narrow((ListingData<Object>) listing, ids, idField(orchestrator));
    }
    if (found instanceof ListingData<?> listing) {
      // as Listing.handleAction does for a plain listing: the groups and the band of a hand-written
      // search that did not compute them itself
      var rowClass = orchestrator.rowClass();
      var data = ((ListingData<Object>) listing).withSynthesizedGroups(rowClass);
      if (orchestrator.behaviourSource() instanceof io.mateu.uidl.interfaces.Listing<?> declaring) {
        data = io.mateu.uidl.interfaces.GroupActions.applyVisibility(declaring, data, httpRequest);
      }
      found = data.withSynthesizedSummary(rowClass);
    }
    return new Data(Map.of("crud", found));
  }

  private static String idField(Crud orchestrator) {
    try {
      return orchestrator.getIdFieldForRow();
    } catch (RuntimeException e) {
      return "id";
    }
  }

  /**
   * The sort criteria arrive from the wire as a JSON list of maps, not as {@link Sort} records —
   * the old unchecked cast let them through and the default in-memory repository blew up with a
   * ClassCastException on the first sorted search.
   */
  private List<Sort> toSorts(Object raw) {
    if (!(raw instanceof List<?> list)) {
      return List.of();
    }
    return list.stream()
        .map(
            item -> {
              if (item instanceof Sort sort) {
                return sort;
              }
              // the grid sends {fieldId, direction}; {field, direction} is the Sort record's own
              // shape. Reading only "field" dropped every sort a user clicked on a crud: the
              // listing looked sorted only because the grid re-sorted the one page it held.
              var field =
                  item instanceof Map<?, ?> m
                      ? (m.get("fieldId") != null ? m.get("fieldId") : m.get("field"))
                      : null;
              if (item instanceof Map<?, ?> map && field != null) {
                var direction = map.get("direction");
                return new Sort(field.toString(), io.mateu.uidl.data.Direction.parse(direction));
              }
              return null;
            })
        .filter(sort -> sort != null)
        .toList();
  }

  private int toInt(Object value, int defaultValue) {
    if (value == null) return defaultValue;
    if (value instanceof Integer i) return i;
    try {
      return Integer.parseInt(value.toString());
    } catch (NumberFormatException e) {
      return defaultValue;
    }
  }

  private static int declaredOr20(int declared) {
    return declared > 0 ? declared : 20;
  }
}
