package io.mateu.core.domain.out.componentmapper;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.domain.out.componentmapper.ReflectionFormFieldMapper.getFormField;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.declarative.orchestrators.crud.FilterCriteriaBuilder;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.MainFilter;
import io.mateu.uidl.annotations.Style;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ColumnActionGroup;
import io.mateu.uidl.data.DateRange;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.GridContent;
import io.mateu.uidl.data.NumberRange;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.FiltersLayout;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.fluent.Listing;
import io.mateu.uidl.fluent.ToolbarButtons;
import io.mateu.uidl.interfaces.*;
import io.mateu.uidl.layout.FilterLayoutSelector;
import java.lang.reflect.Field;
import java.util.Collection;
import java.util.List;

public class PageListingBuilder {

  private static final FilterLayoutSelector FILTER_LAYOUT_SELECTOR = new FilterLayoutSelector();

  public static Collection<? extends Component> getCrud(
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    var filtersClass = getFiltersClass(instance);
    Collection<FormField> filters =
        filtersClass == null
            ? List.of()
            : getFilters(
                filtersClass,
                instance,
                baseUrl,
                route,
                consumedRoute,
                initiatorComponentId,
                httpRequest);
    FiltersLayout filtersLayout =
        FILTER_LAYOUT_SELECTOR.selectLayout(isSearchable(instance), filters.stream().toList(), 0);
    var builder =
        Listing.builder()
            .searchable(isSearchable(instance))
            // @Compact on the listing: dense rows (Vaadin's compact theme, Redwood's grid)
            .compact(
                MetaAnnotations.isPresent(
                    instance.getClass(), io.mateu.uidl.annotations.Compact.class))
            .rowsSelectionEnabled(
                isRowSelectionEnabled(instance) || isMultiValuedSelector(instance, httpRequest))
            // @PageSize / PageSizeSupplier: the listing's DEFAULT page size
            .pageSize(io.mateu.uidl.interfaces.PageSizeSupplier.of(instance))
            .bulkBar(
                instance instanceof io.mateu.uidl.interfaces.Listing<?> listing
                    && listing.bulkBar())
            .infiniteScrolling(
                instance instanceof io.mateu.uidl.interfaces.Listing<?> scrolled
                    && scrolled.infiniteScrolling())
            .groupBy(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec.of(
                        getRowClass(instance), httpRequest)
                    .groupBy())
            .rowStatusField(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec
                    .rowStatusFieldOf(getRowClass(instance)))
            .rowToneWhen(CellRules.toneRulesOf(getRowClass(instance)))
            .groupDisplay(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec
                    .groupDisplayOf(getRowClass(instance)))
            .groupColumns(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec
                    .groupColumnsOf(getRowClass(instance)))
            .summaryPosition(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec
                    .summaryPositionOf(getRowClass(instance)))
            .dragType(
                io.mateu.core.infra.declarative.orchestrators.crud.ListingSummarySpec.dragTypeOf(
                    instance.getClass()))
            .filters(filters)
            .columns(
                withViewOnFirstColumnIfNavigable(
                    instance,
                    getColumns(
                        getRowClass(instance),
                        instance,
                        baseUrl,
                        route,
                        initiatorComponentId,
                        httpRequest)))
            .filtersLayout(filtersLayout)
            .detailPath(getDetailPath(getRowClass(instance)))
            .gridLayout(getGridLayout(instance))
            .gridLayouts(
                instance instanceof io.mateu.uidl.interfaces.Listing<?> listing
                    ? listing.gridLayouts()
                    : List.of())
            .rowsSource(getRestListingSource(instance))
            .rowRoute(getRestListingRowRoute(instance))
            .style(getStyle(instance, httpRequest));

    // @GroupAction methods become buttons on the @GroupBy group header rows; the frontend
    // dispatches them as row actions carrying the group value in _groupValue.
    for (var method : instance.getClass().getMethods()) {
      var groupAction = MetaAnnotations.find(method, io.mateu.uidl.annotations.GroupAction.class);
      if (groupAction != null) {
        builder.groupAction(new Button(groupAction.value(), method.getName()));
      }
    }

    getToolbarButtons(instance, httpRequest).forEach(builder::toolbarItem);
    if (isMultiValuedSelector(instance, httpRequest)) {
      // the selector of a multi-valued @Searchable field: checkboxes + «Add selected»
      builder.toolbarItem(
          Button.builder()
              .label("Add selected")
              .actionId("action-on-row-" + SearchableSelection.ADD_SELECTED_ACTION)
              .buttonStyle(io.mateu.uidl.data.ButtonStyle.primary)
              .build());
    }

    return List.of(builder.build());
  }

  /**
   * A declarative listing whose backend answers the {@code view} action is NAVIGABLE: the first
   * column carries {@code actionId="view"} so every renderer makes the row open the record — the
   * same signal {@code ListRouteResolver.withViewOnFirstColumn} emits on the AutoCrud path.
   * Selectors keep their own {@code select} semantics and are excluded.
   */
  private static Collection<? extends GridContent> withViewOnFirstColumnIfNavigable(
      Object instance, Collection<? extends GridContent> rawColumns) {
    if (!(instance instanceof io.mateu.uidl.interfaces.Listing<?> listing)
        || instance instanceof Selector<?>
        || !listing.supportsAction("view")) {
      return rawColumns;
    }
    // the row opens the record: its technical id is no longer the link, nor a column
    var list = TechnicalIdColumn.withoutTechnicalId(getRowClass(instance), rawColumns);
    if (list.isEmpty() || !(list.get(0) instanceof io.mateu.uidl.data.GridColumn first)) {
      return rawColumns;
    }
    list.set(0, first.toBuilder().actionId("view").build());
    return list;
  }

  /**
   * The listing's toolbar buttons: {@code @ListToolbarButton} methods (label from {@code @Label},
   * actionId = the method name — same annotation the Crud path honors) plus the built-in
   * import/history/export entries. Shared by the crud metadata AND the routed listing's PAGE
   * toolbar (the page header shows title + toolbar on one line; the crud suppresses its copy).
   */
  public static List<Button> getToolbarButtons(Object instance, HttpRequest httpRequest) {
    var buttons = new java.util.ArrayList<Button>();
    getAllMethods(instance.getClass()).stream()
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .filter(
            method ->
                MetaAnnotations.isPresent(
                    method, io.mateu.uidl.annotations.ListToolbarButton.class))
        .sorted(
            java.util.Comparator.comparingInt(
                method -> ToolbarButtons.orderOf(MetaAnnotations.find(method, Toolbar.class))))
        .forEach(
            method -> {
              var label = MetaAnnotations.find(method, io.mateu.uidl.annotations.Label.class);
              // the appearance declared by an @Toolbar on the same method; unset keeps the
              // renderer's default (see ToolbarButtons)
              buttons.add(
                  io.mateu.core.domain.ActionEnablement.decorate(
                      ToolbarButtons.listToolbarButton(
                          method.getName(),
                          label != null ? label.value() : FieldMetadataExtractor.getLabel(method),
                          MetaAnnotations.find(method, Toolbar.class),
                          MetaAnnotations.find(
                              method, io.mateu.uidl.annotations.ListToolbarButton.class),
                          MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class)),
                      method,
                      httpRequest));
            });
    if (instance instanceof io.mateu.uidl.interfaces.UploadEnabled) {
      buttons.add(new Button("Import", "import"));
    }
    if (instance instanceof io.mateu.uidl.interfaces.Auditable) {
      buttons.add(new Button("History", "history"));
    }
    if (instance instanceof io.mateu.uidl.interfaces.Listing<?> listing) {
      buttons.addAll(
          io.mateu.core.domain.act.ListingExporters.exportButtons(
              listing, ExporterContext.available()));
    }
    return buttons;
  }

  private static GridLayout getGridLayout(Object instance) {
    if (instance instanceof io.mateu.uidl.interfaces.Listing<?> listing) {
      return listing.gridLayout();
    }
    return GridLayout.auto;
  }

  /**
   * The {@code @RestListing(rowRoute)} of the listing class, or null (a row click does nothing).
   */
  private static String getRestListingRowRoute(Object instance) {
    var a = MetaAnnotations.find(instance.getClass(), io.mateu.uidl.annotations.RestListing.class);
    if (a != null && !a.rowRoute().isBlank()) {
      return a.rowRoute();
    }
    // @RowRoute on a plain Listing: only the CRUD path (ListRouteResolver) used to read it, so the
    // rows of a listing with no interaction capabilities did nothing
    var rowRoute =
        MetaAnnotations.find(instance.getClass(), io.mateu.uidl.annotations.RowRoute.class);
    return rowRoute == null || rowRoute.value().isBlank() ? null : rowRoute.value();
  }

  /**
   * A client-side external rows source when the listing class carries {@code @RestListing} — the
   * renderer fetches the endpoint directly and maps each JSON item into a row by column name. Null
   * otherwise.
   */
  private static io.mateu.uidl.data.RestDataSource getRestListingSource(Object instance) {
    var a = MetaAnnotations.find(instance.getClass(), io.mateu.uidl.annotations.RestListing.class);
    if (a == null) {
      return null;
    }
    var headers = new java.util.LinkedHashMap<String, String>();
    for (String h : a.headers()) {
      int i = h.indexOf(':');
      if (i > 0) {
        headers.put(h.substring(0, i).trim(), h.substring(i + 1).trim());
      }
    }
    return io.mateu.uidl.data.RestDataSource.builder()
        .ref(a.source())
        .url(a.url())
        .method(io.mateu.core.domain.DeclaredRestMethod.of(a.source(), a.method(), "GET"))
        .headers(headers)
        .body(a.body())
        .itemsPath(a.itemsPath())
        .proxy(a.proxy())
        .build();
  }

  /**
   * The listing box's own style. 30rem is what a listing WANTS, not what it demands: capping it at
   * the container makes a narrow window scroll the grid sideways INSIDE the listing instead of
   * pushing the whole page — title and toolbar included — off to the left. A bare {@code min-width}
   * did the latter, which only stopped being visible because an undeclared listing used to turn
   * itself into cards below 30rem.
   */
  public static final String LISTING_BOX_STYLE = "min-width: min(30rem, 100%); display: block;";

  private static String getStyle(Object instance, HttpRequest httpRequest) {
    var style = LISTING_BOX_STYLE;
    if (MetaAnnotations.isPresent(instance.getClass(), Style.class)) {
      style += MetaAnnotations.find(instance.getClass(), Style.class).value();
    }
    return style;
  }

  /**
   * A {@link Selector} opened by a multi-valued {@code @Searchable} field (List, Set or array of
   * ids): its rows can be checked and added at once (see {@code CodeSearchFieldActionRunner}).
   */
  static boolean isMultiValuedSelector(Object instance, HttpRequest httpRequest) {
    return instance instanceof Selector<?> && SearchableSelection.isMulti(httpRequest);
  }

  private static boolean isRowSelectionEnabled(Object instance) {
    if (instance instanceof io.mateu.uidl.interfaces.Listing<?> listing) {
      return listing.selectionEnabled() || hasBulkButton(instance);
    }
    if (instance instanceof ReactiveListing<?> reactiveListing) {
      return reactiveListing.selectionEnabled() || hasBulkButton(instance);
    }
    if (instance != null) {
      return getAllMethods(instance.getClass()).stream()
          .anyMatch(method -> MetaAnnotations.isPresent(method, Toolbar.class));
    }
    return false;
  }

  /** A bulk button works on the checked rows: without the boxes it could never be pressed. */
  private static boolean hasBulkButton(Object instance) {
    return getAllMethods(instance.getClass()).stream()
        .map(
            method ->
                MetaAnnotations.find(method, io.mateu.uidl.annotations.ListToolbarButton.class))
        .anyMatch(button -> button != null && button.rowsSelectedRequired());
  }

  private static boolean isSearchable(Object instance) {
    return instance instanceof Searchable;
  }

  private static Class getRowClass(Object instance) {
    if (instance instanceof ReactiveListing<?> reactiveListing) {
      return reactiveListing.rowClass();
    }
    return getGenericClass(instance.getClass(), io.mateu.uidl.interfaces.Listing.class, "Row");
  }

  /** The filters type comes from the {@link Filterable} capability; null = no filter bar. */
  private static Class getFiltersClass(Object instance) {
    if (instance instanceof Filterable<?> filterable) {
      return filterable.filtersClass();
    }
    return null;
  }

  public static Collection<? extends GridContent> getColumns(
      Class rowClass,
      Object instance,
      String baseUrl,
      String route,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return ListingColumnBuilder.getColumns(
        rowClass, instance, baseUrl, route, initiatorComponentId, httpRequest);
  }

  /**
   * The row's {@code @Details} field, opened under the row on a click. A navigable row keeps its
   * navigation on the first column's link, so the two do not compete for the same click.
   */
  public static String getDetailPath(Class rowClass) {
    return ListingColumnBuilder.getDetailPath(rowClass);
  }

  public static Collection<FormField> getFilters(
      Class filtersClass,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest) {
    return getFilters(
        filtersClass,
        instance,
        baseUrl,
        route,
        consumedRoute,
        initiatorComponentId,
        httpRequest,
        false,
        false);
  }

  /**
   * With {@code crudFilterSemantics} (the AutoCrud listing path) filters get the richer widgets
   * whose values travel OUTSIDE the entity-shaped example object: temporals as from/to date ranges,
   * {@code @RangeFilter} numerics as min/max ranges, enums as multi-selects (IN). Declarative
   * Listings, navigable or not, keep the classic single-value widgets — their custom Filters
   * classes are hydrated as-is and would not survive lists or {@code _from}/{@code _to} keys.
   * {@code rangeAnnotations}: the search takes the bounds of a {@code @RangeFilter} as criteria.
   */
  public static Collection<FormField> getFilters(
      Class filtersClass,
      Object instance,
      String baseUrl,
      String route,
      String consumedRoute,
      String initiatorComponentId,
      HttpRequest httpRequest,
      boolean crudFilterSemantics,
      boolean rangeAnnotations) {
    return getAllFields(filtersClass).stream()
        .filter(field -> filterFilterField(field, instance, httpRequest))
        .filter(
            field ->
                !ColumnActionGroup.class.equals(field.getType())
                    && (!Collection.class.isAssignableFrom(field.getType())
                        || FilterStateAssembler.enumSetElementType(field) != null))
        .map(
            field -> {
              FormField formField;
              if (isTypedFilter(field)) {
                formField = buildTypedFilterField(field, instance, httpRequest);
              } else {
                formField =
                    (FormField)
                        getFormField(
                            field,
                            instance,
                            baseUrl,
                            route,
                            consumedRoute,
                            initiatorComponentId,
                            httpRequest,
                            false,
                            2,
                            0);
                if (rangeAnnotations && FilterCriteriaBuilder.isRangeAnnotatedNumeric(field)) {
                  formField = formField.toBuilder().stereotype(FieldStereotype.numberRange).build();
                } else if (crudFilterSemantics
                    && FilterCriteriaBuilder.isTemporal(field.getType())) {
                  formField = formField.toBuilder().stereotype(FieldStereotype.dateRange).build();
                } else if (crudFilterSemantics && field.getType().isEnum()) {
                  formField = formField.toBuilder().stereotype(FieldStereotype.multiSelect).build();
                }
              }
              var mainFilter = MetaAnnotations.find(field, MainFilter.class);
              if (mainFilter != null) {
                return formField.toBuilder()
                    .mainFilter(true)
                    .foldsToChip(mainFilter.foldsToChip())
                    .build();
              }
              return formField;
            })
        .toList();
  }

  /**
   * A TYPED filter field ({@link DateRange}, {@link NumberRange}, {@code Set<SomeEnum>}) gets its
   * range/multi-select widget on ANY listing — the type is the developer's explicit ask, unlike the
   * crud-semantics inference which only applies on the AutoCrud path. These types would confuse the
   * standard form-field mapper (a record field becomes a nested form), so the filter FormField is
   * built directly: the smart search bar only needs id, label, stereotype and (for multi-selects)
   * the options.
   */
  private static boolean isTypedFilter(Field field) {
    return DateRange.class.equals(field.getType())
        || NumberRange.class.equals(field.getType())
        || FilterStateAssembler.enumSetElementType(field) != null;
  }

  private static FormField buildTypedFilterField(
      Field field, Object instance, HttpRequest httpRequest) {
    FieldStereotype stereotype;
    FieldDataType dataType;
    List<Option> options = List.of();
    if (DateRange.class.equals(field.getType())) {
      stereotype = FieldStereotype.dateRange;
      dataType = FieldDataType.date;
    } else if (NumberRange.class.equals(field.getType())) {
      stereotype = FieldStereotype.numberRange;
      dataType = FieldDataType.number;
    } else {
      stereotype = FieldStereotype.multiSelect;
      dataType = FieldDataType.string;
      options = FieldMetadataExtractor.getOptions(field, instance, httpRequest);
      if (options.isEmpty()) {
        options =
            FieldMetadataExtractor.enumOptions(FilterStateAssembler.enumSetElementType(field));
      }
    }
    return FormField.builder()
        .id(field.getName())
        .label(FieldMetadataExtractor.getLabel(field, instance, httpRequest))
        .dataType(dataType)
        .stereotype(stereotype)
        .options(options)
        .build();
  }

  private static boolean filterFilterField(Field field, Object instance, HttpRequest httpRequest) {
    var valid = FormFieldFilter.filterField(field, false, false, instance, httpRequest);
    if (valid) {
      // enums are filterable too (they render as a select with the enum options) — isBasic
      // doesn't know them, and dropping them here left e.g. status filters silently missing;
      // same for the explicit typed filters (DateRange/NumberRange/Set-of-enum)
      if (!isBasic(field.getType()) && !field.getType().isEnum() && !isTypedFilter(field)) {
        return false;
      }
    }
    return valid;
  }
}
