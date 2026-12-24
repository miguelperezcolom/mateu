package io.mateu.core.application.runaction;

import io.mateu.core.domain.load.LoadPaths;
import io.mateu.core.domain.load.LoadRules;
import io.mateu.core.domain.out.UiIncrementMapperProvider;
import io.mateu.core.domain.out.componentmapper.LoadAnnotations;
import io.mateu.core.domain.out.fragmentmapper.mappers.DataMapper;
import io.mateu.core.domain.out.fragmentmapper.mappers.Loads;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.core.infra.uploads.UploadTickets;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.ReactiveListing;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import reactor.core.publisher.Mono;

/**
 * The seals a listing's rows carry for the columns the server loads after them ({@code _seals}:
 * column id → seal). A seal says what the row had, for this caller, in this page, listing, column
 * and source; the call for the cell is answered from it, never from what the browser says the row
 * is.
 */
final class RowSeals {

  /** The row's key its seals travel under. */
  static final String ROW_SEALS = "_seals";

  private RowSeals() {}

  /** {@code increment} with its rows sealed; the same instance when no column asks for it. */
  static Mono<UIIncrementDto> apply(
      UIIncrementDto increment, RunActionCommand command, UiIncrementMapperProvider mappers) {
    if (increment == null || increment.fragments() == null || command.httpRequest() == null) {
      return Mono.justOrEmpty(increment);
    }
    var view = command.httpRequest().getAttribute(io.mateu.core.domain.RoutedView.ATTRIBUTE);
    if (view == null
        || increment.fragments().stream().noneMatch(RowSeals::carriesRows)
        || !mayLoadColumns(view, command.httpRequest())) {
      return Mono.just(increment);
    }
    return DrawnLoads.of(view, command, mappers)
        .map(drawn -> withSeals(increment, view, drawn.columns(), command.httpRequest()));
  }

  private static UIIncrementDto withSeals(
      UIIncrementDto increment,
      Object view,
      List<DrawnLoads.Column> columns,
      HttpRequest httpRequest) {
    var sealed =
        LoadFallback.loadsLater(httpRequest)
            ? columns.stream().filter(DrawnLoads.Column::sealed).toList()
            : columns; // it gets no cell of them at all
    if (sealed.isEmpty()) {
      return increment;
    }
    var fragments = new ArrayList<UIFragmentDto>();
    for (var fragment : increment.fragments()) {
      fragments.add(
          carriesRows(fragment)
              ? fragment.withData(sealed((Map<?, ?>) fragment.data(), view, sealed, httpRequest))
              : fragment);
    }
    return increment.withFragments(fragments);
  }

  private static boolean carriesRows(UIFragmentDto fragment) {
    return fragment != null
        && fragment.data() instanceof Map<?, ?> data
        && data.values().stream().anyMatch(ListingData.class::isInstance);
  }

  private static Map<Object, Object> sealed(
      Map<?, ?> data, Object view, List<DrawnLoads.Column> columns, HttpRequest httpRequest) {
    var out = new LinkedHashMap<Object, Object>(data);
    data.forEach(
        (key, value) -> {
          var own =
              columns.stream().filter(c -> c.listingId().equals(String.valueOf(key))).toList();
          if (own.isEmpty()
              || !(value instanceof ListingData<?> listing)
              || listing.page() == null) {
            return;
          }
          out.put(key, withSeals(listing, view, own, httpRequest));
        });
    return out;
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static Object withSeals(
      ListingData listing, Object view, List<DrawnLoads.Column> columns, HttpRequest httpRequest) {
    var page = listing.page();
    var rows = new ArrayList<Object>();
    for (int i = 0; i < page.content().size(); i++) {
      // only what the caller may read of the row: a seal is signed, not encrypted
      var row =
          DataMapper.mapItem(
              page.content().get(i), page.pageNumber() * page.pageSize() + i, httpRequest);
      rows.add(row instanceof Map<?, ?> map ? withSeals(map, view, columns, httpRequest) : row);
    }
    return listing.withPage(page.withContent(rows));
  }

  static Map<Object, Object> withSeals(
      Map<?, ?> row, Object view, List<DrawnLoads.Column> columns, HttpRequest httpRequest) {
    if (!LoadFallback.loadsLater(httpRequest)) {
      return LoadFallback.withoutCells(row, columns);
    }
    var seals = new LinkedHashMap<String, Object>();
    for (var column : columns) {
      seals.put(
          column.columnId(),
          UploadTickets.issueSeal(
              DrawnLoads.rowTypeOf(view),
              DrawnLoads.originOf(view, column, httpRequest),
              valuesOf(row, column),
              httpRequest));
    }
    var out = new LinkedHashMap<Object, Object>(row);
    out.put(ROW_SEALS, seals);
    return out;
  }

  /** The row's values the column's source reads, by full path; what is not there is not named. */
  private static Map<String, Object> valuesOf(Map<?, ?> row, DrawnLoads.Column column) {
    var plain = asJson(row);
    var values = new LinkedHashMap<String, Object>();
    var source = Loads.resolved(LoadRules.sourceOf(column.load()));
    for (var ref : LoadRules.wireReads(column.load(), source)) {
      if (ref.startsWith("row.")) {
        var value = LoadPaths.pathOf(plain, ref.substring(4));
        if (value != LoadPaths.MISSING) {
          values.put(ref.substring(4), value);
        }
      }
    }
    return values;
  }

  /** The row as it travels: a nested object is its properties, a date its text. */
  private static Object asJson(Map<?, ?> row) {
    return io.mateu.core.infra.WireMapper.shared().convertValue(row, Map.class);
  }

  // ── whether the view has such columns at all, without drawing it ──────────────────────────

  private static boolean mayLoadColumns(Object view, HttpRequest httpRequest) {
    Class<?> rowType =
        view instanceof Listing<?> listing
            ? listing.rowClass()
            : view instanceof ReactiveListing<?> listing
                ? listing.rowClass()
                : view
                        instanceof
                        io.mateu.core.infra.declarative.orchestrators.crud.Crud<?, ?, ?, ?, ?, ?>
                            crud
                    ? crud.rowClass()
                    : null;
    if (rowType != null
        && AllFieldsProvider.getAllFields(rowType).stream()
            .anyMatch(field -> LoadAnnotations.ofColumn(field) != null)) {
      return true;
    }
    if (view instanceof io.mateu.uidl.interfaces.DtoSupplier) {
      return false; // it draws its own dto: no load of ours is in it
    }
    if (view instanceof ComponentTreeSupplier supplier) {
      return !LayoutLoads.of(supplier.component(httpRequest), httpRequest).isEmpty();
    }
    return view instanceof Component && !LayoutLoads.of(view, httpRequest).isEmpty();
  }
}
