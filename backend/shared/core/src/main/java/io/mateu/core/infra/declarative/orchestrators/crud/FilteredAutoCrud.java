package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.declarative.orchestrators.crud.CrudAdapterHelper.getIdField;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.*;
import java.util.List;
import java.util.Map;

public abstract class FilteredAutoCrud<Filters, T extends Identifiable>
    extends Crud<T, T, T, Filters, T, String> {

  @Override
  public T view(String id, HttpRequest httpRequest) {
    return buildNamedView(id, httpRequest);
  }

  @Override
  public T edit(String id, HttpRequest httpRequest) {
    return buildNamedView(id, httpRequest);
  }

  @Override
  public T creationForm(HttpRequest httpRequest) {
    return buildCreationForm(httpRequest);
  }

  @Override
  public void deleteAllById(List<String> selectedIds, HttpRequest httpRequest) {
    store().deleteAllById(selectedIds);
  }

  @SuppressWarnings("unchecked")
  public ListingData<T> fetchRows(
      String searchText, Filters filters, Pageable pageable, HttpRequest httpRequest) {
    // For AutoCrud, Filters == T (filtersClass() == entityClass()) and the instance is forwarded so
    // custom repositories can apply field-level filtering. Subclasses with their own filters type
    // must override fetchRows to apply them — forwarding an incompatible type would CCE in find().
    T rowFilters = entityClass().isInstance(filters) ? (T) filters : null;
    var spec = ListingSummarySpec.of(rowClass(), httpRequest);
    var data =
        new ListingData<>(store().find(searchText, rowFilters, spec.prependGroupSort(pageable)));
    return withSummaries(data, spec, searchText, rowFilters, List.of(), httpRequest);
  }

  /**
   * Like {@link #fetchRows(String, Object, Pageable, HttpRequest)} plus the range/multi-select
   * criteria. Without criteria it delegates to the 3-arg repository {@code find} so repositories
   * that only override that one keep their behaviour for plain searches.
   */
  @SuppressWarnings("unchecked")
  public ListingData<T> fetchRows(
      String searchText,
      Filters filters,
      List<io.mateu.uidl.data.FilterCriterion> criteria,
      Pageable pageable,
      HttpRequest httpRequest) {
    if (criteria == null || criteria.isEmpty()) {
      return fetchRows(searchText, filters, pageable, httpRequest);
    }
    T rowFilters = entityClass().isInstance(filters) ? (T) filters : null;
    var spec = ListingSummarySpec.of(rowClass(), httpRequest);
    var data =
        new ListingData<>(
            store().find(searchText, rowFilters, criteria, spec.prependGroupSort(pageable)));
    return withSummaries(data, spec, searchText, rowFilters, criteria, httpRequest);
  }

  /**
   * Attaches the {@code @Aggregate} totals and {@code @GroupBy} group subtotals to the page —
   * computed by {@link CrudStore#summaries} over the WHOLE filtered set (in memory by default;
   * repositories backed by a database override it with one aggregate query).
   */
  private ListingData<T> withSummaries(
      ListingData<T> data,
      ListingSummarySpec spec,
      String searchText,
      T rowFilters,
      List<io.mateu.uidl.data.FilterCriterion> criteria,
      HttpRequest httpRequest) {
    var band = io.mateu.uidl.data.SummaryBands.declaredOn(rowClass());
    // the band is computed from every @Aggregate column, one line per value of its key: when the
    // caller may not read one of them it is left out whole (spec is already theirs: narrower than
    // the row class's own means something was taken out; a hidden key is asked directly)
    var bandIsTheirs =
        band != null
            && spec.aggregates().size() == ListingSummarySpec.of(rowClass()).aggregates().size()
            && !io.mateu.core.domain.SaidText.notSaidWhole(rowClass(), httpRequest)
                .contains(band.by())
            && !io.mateu.core.domain.SaidText.isUnordered(rowClass(), band.by());
    if (bandIsTheirs) {
      // @Summary: one line per key over the WHOLE filtered set, a second grouping just for the band
      var by = band.by() == null || band.by().isBlank() ? null : band.by();
      var perKey = store().summaries(searchText, rowFilters, criteria, spec.aggregates(), by);
      data =
          data.withSummary(
              io.mateu.uidl.data.SummaryBands.fromSummaries(rowClass(), band.by(), perKey));
    }
    if (spec.isEmpty()) {
      return data;
    }
    var summaries =
        store().summaries(searchText, rowFilters, criteria, spec.aggregates(), spec.groupBy());
    return data.withAggregates(summaries.totals()).withGroups(summaries.groups());
  }

  /** The entity shown in the read-only view and the edit form. Override to customise the load. */
  public T buildNamedView(String id, HttpRequest httpRequest) {
    if (io.mateu.core.infra.offline.OfflineTemplates.isTemplate(id, httpRequest)) {
      // an offline pack's template: the record pages rendered with no real record's values
      return io.mateu.core.infra.offline.OfflineTemplates.templateOf(
          entityClass(), getIdFieldForRow(), httpRequest);
    }
    return store().findById(id).orElseThrow();
  }

  /** The entity backing the creation form. Override to return a pre-populated instance. */
  @SuppressWarnings("unchecked")
  public T buildCreationForm(HttpRequest httpRequest) {
    Map<String, Object> data = Map.of();
    if (!"create".equals(httpRequest.runActionRq().actionId())) {
      // a crud inside a record master's tab (/customers/7/orders/new): the new child already
      // belongs to the master — its field named like the route's :customerId starts filled in
      data =
          io.mateu.core.application.runaction.RouteChains.scopeValuesFor(
              entityClass(), httpRequest);
    }
    if ("create".equals(httpRequest.runActionRq().actionId())) {
      if (httpRequest.runActionRq().parameters() != null
          && httpRequest.runActionRq().parameters().containsKey("initiatorState")) {
        data = (Map<String, Object>) httpRequest.runActionRq().parameters().get("initiatorState");
      }
    }
    return (T)
        MateuBeanProvider.getSingletonBean(InstanceFactory.class)
            .newInstance(entityClass(), data, httpRequest);
  }

  @SuppressWarnings("unchecked")
  T toEntity(HttpRequest httpRequest) {
    // parameters is nullable on the wire — without the guard a save with no parameters NPEd
    // before ever reaching the componentState fallback below.
    var parameters = httpRequest.runActionRq().parameters();
    var initiatorState =
        parameters != null ? (Map<String, Object>) parameters.get("initiatorState") : null;
    if (initiatorState != null) {
      return (T) MateuInstanceFactory.newInstance(entityClass(), initiatorState, httpRequest);
    }
    return httpRequest.getComponentState(entityClass());
  }

  /** The state the save was posted with: the bubbled form's ({@code initiatorState}), else own. */
  @SuppressWarnings("unchecked")
  private Map<String, Object> postedState(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    var initiatorState =
        parameters != null ? (Map<String, Object>) parameters.get("initiatorState") : null;
    return initiatorState != null ? initiatorState : httpRequest.runActionRq().componentState();
  }

  /**
   * The entity an edit saves: the posted state, except for what the edit form did not let the user
   * change — its read-only and hidden fields and the record's id — which keep the values of the
   * record the route names (see {@link ClientWritableFields}).
   */
  @SuppressWarnings("unchecked")
  T toEditedEntity(HttpRequest httpRequest) {
    var posted = postedState(httpRequest);
    var postedId = posted != null ? posted.get(getIdFieldForRow()) : null;
    // a drawer's save names no record in its route (it is sent with the listing's or, for a crud
    // that is a menu entry, the app's — /rates with consumed route ""): the record is the one the
    // drawer's state names. Read as a record route, the crud's own segment was taken for the id and
    // every save was refused as "no longer exists".
    var routeId =
        editInDrawer() && postedId != null
            ? null
            : io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor
                .idFromRoute(this, httpRequest);
    var loaded = routeId != null ? recordAt(routeId) : null;
    if (routeId != null && loaded == null) {
      // the route names a record that is not there: saving the posted state as it came would let a
      // forged route (/products/does-not-exist/edit) write every field of the record the posted id
      // names, read-only ones included (GA review). Refused, like an inline row edit.
      throw new io.mateu.uidl.UserFacingException(
          "This record no longer exists. Reload the list to see the current records.");
    }
    if (loaded == null && postedId != null) {
      loaded = store().findById(String.valueOf(postedId)).orElse(null); // a drawer: no record url
    }
    if (loaded == null) {
      // nothing stored to compare with: a NEW record, held to what a creation form lets the user
      // write — never the posted state as it came
      return toCreatedEntity(httpRequest);
    }
    return ClientWritableFields.entityFor(
        entityClass(), posted, loaded, getIdFieldForRow(), false, httpRequest);
  }

  /**
   * The record a route tail names: the tail itself (an id may carry slashes), else what is left of
   * it once leading segments are dropped — the mount the browser left on the route.
   */
  private T recordAt(String tail) {
    var candidate = tail;
    while (candidate != null && !candidate.isEmpty()) {
      var found = store().findById(candidate);
      if (found.isPresent()) {
        return found.get();
      }
      int slash = candidate.indexOf('/');
      candidate = slash >= 0 ? candidate.substring(slash + 1) : null;
    }
    return null;
  }

  /**
   * The entity a create saves: the posted state, except for the fields the creation form showed
   * read-only or did not show, which keep the values of a fresh creation form.
   */
  @SuppressWarnings("unchecked")
  T toCreatedEntity(HttpRequest httpRequest) {
    var fresh =
        MateuBeanProvider.getBean(InstanceFactory.class)
            .newInstance(
                entityClass(),
                io.mateu.core.application.runaction.RouteChains.scopeValuesFor(
                    entityClass(), httpRequest),
                httpRequest);
    return ClientWritableFields.entityFor(
        entityClass(), postedState(httpRequest), fresh, getIdFieldForRow(), true, httpRequest);
  }

  @Override
  public Class<T> entityClass() {
    return getGenericClass(getClass(), FilteredAutoCrud.class, "T");
  }

  public Class filtersClass() {
    return entityClass();
  }

  public Class rowClass() {
    return entityClass();
  }

  public Class viewClass() {
    return entityClass();
  }

  @Override
  public Class editorClass() {
    return entityClass();
  }

  @Override
  public Class creationFormClass() {
    return entityClass();
  }

  @Override
  public String save(HttpRequest httpRequest) {
    var entity = toEditedEntity(httpRequest);
    // the browser checked the entity's constraints; the server does not take its word for it
    io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck.enforce(
        entity, httpRequest, false);
    // what the store is about to do decides the permission, not the action's name: a save naming
    // no stored record inserts one
    var stored = storedWith(entity.id());
    if (stored.isEmpty()) {
      CrudWriteGate.checkCreate(this);
      RecordCalls.judgeCreate(this, httpRequest);
    } else {
      RecordCalls.judge(this, entity.id(), true, httpRequest);
      RecordCalls.judgeFound(this, stored.get(), true, httpRequest);
    }
    // optimistic locking (@Version field): reject the save when someone else saved in between,
    // bump the version otherwise — both no-ops for entities without a version field. Both answer
    // the entity to save: a record cannot be changed in place, so it comes back rebuilt
    entity = OptimisticLock.bumped(OptimisticLock.checked(entity, stored, httpRequest));
    store().save(entity);
    return entity.id();
  }

  @Override
  @SuppressWarnings("unchecked")
  public Object updateRow(Map<String, Object> row, HttpRequest httpRequest) {
    // the same protection as save (NM11): the row names a STORED record — an unknown id is refused,
    // never inserted —, the fields the user may not write keep the stored values, and the row (its
    // columns only) is laid over the stored record, so the fields it does not carry are kept
    var id = row == null ? null : row.get(getIdFieldForRow());
    var loaded = id == null ? null : store().findById(String.valueOf(id)).orElse(null);
    if (loaded == null) {
      throw new io.mateu.uidl.UserFacingException(
          "This row no longer exists. Reload the list to see the current rows.");
    }
    var entity =
        ClientWritableFields.entityFor(
            entityClass(),
            ClientWritableFields.gridCells(entityClass(), row, httpRequest),
            loaded,
            getIdFieldForRow(),
            false,
            httpRequest);
    io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck.enforce(
        entity, httpRequest, false);
    entity =
        OptimisticLock.bumped(
            OptimisticLock.checked(entity, java.util.Optional.of(loaded), httpRequest));
    store().save(entity);
    return io.mateu.uidl.data.Message.success("Saved");
  }

  @Override
  public String create(HttpRequest httpRequest) {
    var entity = toCreatedEntity(httpRequest);
    io.mateu.core.domain.out.fragmentmapper.mappers.ServerConstraintCheck.enforce(
        entity, httpRequest, true);
    // the id is the user's to choose on a creation form: one that names a stored record would
    // REPLACE it — built from a creation form, so every field the user cannot see or write would
    // go back to its default (GA round 2, N3). Refused: a New form creates, it never edits.
    var taken = storedWith(entity.id());
    if (taken.isPresent()) {
      RecordCalls.judge(this, entity.id(), httpRequest);
      RecordCalls.judgeFound(this, taken.get(), false, httpRequest);
      CrudWriteGate.checkEdit(this);
      throw new io.mateu.uidl.UserFacingException(
          "A record with this id already exists. Choose another id, or open the record to edit"
              + " it.");
    }
    var id = store().save(entity);
    if ((id == null || id.isBlank()) && (entity.id() == null || entity.id().isBlank())) {
      // a technical id is never taken from a create: a store that assigns none keys every new
      // record by the same empty id, each create replacing the last — said, never "saved" (GA
      // review 2, B-1; the same text in .NET and Python)
      throw new io.mateu.uidl.UserFacingException(STORE_ASSIGNED_NO_ID);
    }
    return id;
  }

  /** What a create answers when the store saved the new record without an id. */
  static final String STORE_ASSIGNED_NO_ID =
      "The record was saved without an id. The store must assign the id of a new record, or the"
          + " id field must be marked EditableOnlyWhenCreating so the user types it.";

  private java.util.Optional<T> storedWith(String id) {
    return id == null || id.isBlank() ? java.util.Optional.empty() : store().findById(id);
  }

  @Override
  public String getIdFieldForRow() {
    return getIdField(entityClass());
  }

  @Override
  @SuppressWarnings("unchecked")
  public ListingData<T> search(io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
    var criteria = request.criteria();
    if (request.hasIds()) {
      // the store applies the id-set filter like any other list condition: on its id field
      criteria = new java.util.ArrayList<>(criteria);
      criteria.add(
          new io.mateu.uidl.data.FilterCriterion(
              getIdFieldForRow(),
              io.mateu.uidl.data.FilterOperator.in,
              List.copyOf(request.ids())));
    }
    return fetchRows(
        request.searchText(),
        (Filters) request.filters(),
        criteria,
        request.pageable(),
        httpRequest);
  }

  /** The data-access port for this crud's entity. */
  public abstract CrudStore<T> store();
}
