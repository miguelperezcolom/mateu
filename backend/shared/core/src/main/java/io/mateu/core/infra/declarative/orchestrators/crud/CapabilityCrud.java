package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.NoFilters;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.Deletable;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.RouteHandler;
import io.mateu.uidl.interfaces.Searchable;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * Bridges a plain routed {@link Listing} that declares interaction capabilities ({@link Navigable},
 * {@link Editable}, {@link Creatable}, {@link Deletable}) into the CRUD orchestration engine: the
 * page becomes a mediator serving ONLY the routes/buttons of the declared capabilities — rows are
 * clickable only when Navigable, New appears only when Creatable, selection+Delete only when
 * Deletable, and an Editable-without-Navigable listing opens the editor in a drawer over the
 * listing (the "editable listing" idiom). Same substitution pattern as {@code
 * AdaptedComponentTree}/{@code InferredDashboard}: the wire advertises the LISTING's class as
 * serverSideType, so round-trips re-create the listing and re-bridge it here.
 */
@Slf4j
@SuppressWarnings({"unchecked", "rawtypes"})
public class CapabilityCrud extends Crud<Object, Object, Object, Object, Object, Object> {

  private static final Set<Class<?>> VERSIONS_LOOKED_AT = ConcurrentHashMap.newKeySet();

  // transient: the bridged listing is the BEHAVIOUR behind this crud, not a nested form of it — a
  // non-transient field made the action collector advertise its actions again under a
  // "nested-form-action-target-" prefix
  private final transient Listing<Object> target;

  public CapabilityCrud(Object target) {
    this.target = (Listing<Object>) target;
  }

  /** A plain routed listing (no orchestrator) declaring at least one interaction capability. */
  public static boolean bridgeable(Object instance) {
    return instance instanceof Listing<?>
        && !(instance instanceof RouteHandler)
        && (instance instanceof Navigable<?, ?>
            || instance instanceof Editable<?, ?>
            || instance instanceof Creatable<?, ?>
            || instance instanceof Deletable<?>);
  }

  public static Object bridgeIfNeeded(Object instance) {
    return bridgeable(instance) ? new CapabilityCrud(instance) : instance;
  }

  /**
   * The same, with the bridge's routing restored from the page state: the instance hydrated from
   * that state is the LISTING, which has no routing fields of its own, so the record the state
   * points at would otherwise be dropped on every round trip.
   */
  public static Object bridgeIfNeeded(Object instance, java.util.Map<String, Object> state) {
    var bridged = bridgeIfNeeded(instance);
    if (bridged instanceof CapabilityCrud crud) {
      crud.restoreRouting(state);
    }
    return bridged;
  }

  public Object target() {
    return target;
  }

  // ── lifecycle delegation ──────────────────────────────────────────────────

  @Override
  public ListingData<Object> search(SearchRequest request, HttpRequest httpRequest) {
    return target.search(request, httpRequest);
  }

  @Override
  public Object view(Object id, HttpRequest httpRequest) {
    if (!canView()) throw new UnsupportedOperationException("not navigable");
    return ((Navigable<Object, Object>) target).view(id, httpRequest);
  }

  @Override
  public Object edit(Object id, HttpRequest httpRequest) {
    if (!canEdit()) throw new UnsupportedOperationException("not editable");
    return ((Editable<Object, Object>) target).edit(id, httpRequest);
  }

  @Override
  public Object save(HttpRequest httpRequest) {
    if (!canEdit()) throw new UnsupportedOperationException("not editable");
    // the listing's save starts from the record edit(id) answers: what the editor did not let the
    // user write (its id, read-only, hidden or locked fields) keeps that record's values
    var editorClass = editorClass();
    // the editor's key the way the listing resolves its rows' ids (@PrimaryKey, a field called id,
    // else the first field): a record keyed by a business code (code, sku…) found no id with the
    // narrower rule, so the save ran under CREATION rules and zeroed every read-only field (GA
    // round 2, N2)
    var idField = CrudAdapterHelper.getIdField(editorClass);
    var id = editedId(idField, httpRequest);
    RecordCalls.judge(this, id, true, httpRequest);
    var baseline = id == null ? null : editBaseline(id, httpRequest);
    RecordCalls.judgeFound(this, baseline, true, httpRequest);
    if (baseline == null) {
      // a save edits a record the listing holds: with none to start from, the posted state is not
      // laid over anything — refused, as an AutoCrud refuses a save of a record that is gone
      throw new io.mateu.uidl.UserFacingException(
          "This record no longer exists. Reload the list to see the current records.");
    }
    // somebody saved it since the form was opened: the conflict dialog, as in an AutoCrud
    var checked = OptimisticLock.checkedEditor(baseline, httpRequest);
    var saved =
        ClientWritableFields.runWithWritableState(
            checked,
            editorClass,
            baseline,
            idField,
            false,
            rq -> ((Editable<Object, Object>) target).save(rq));
    warnOfAVersionThatStays(editorClass, baseline, id, httpRequest);
    return saved;
  }

  /**
   * Said once per editor: a {@code @Version} its own save does not move forward guards nothing, and
   * nobody would know until a change is lost.
   */
  private void warnOfAVersionThatStays(
      Class<?> editorClass, Object before, Object id, HttpRequest httpRequest) {
    var version = OptimisticLock.versionField(editorClass);
    if (version.isEmpty() || !VERSIONS_LOOKED_AT.add(editorClass)) {
      return;
    }
    try {
      var was = version.get().get(before);
      var after = editBaseline(id, httpRequest);
      // the same object, edited in place, says nothing of what it was
      if (after != null && after != before && Objects.equals(was, version.get().get(after))) {
        log.warn(
            "{} saved a {} and its @Version '{}' is still {}: move it forward in save(), or two"
                + " people editing the same record overwrite each other",
            target.getClass().getName(),
            editorClass.getSimpleName(),
            version.get().getName(),
            was);
      }
    } catch (Exception notNow) {
      log.debug("The version of {} could not be looked at", editorClass.getName(), notNow);
    }
  }

  private Object editBaseline(Object id, HttpRequest httpRequest) {
    try {
      return ((Editable<Object, Object>) target).edit(id, httpRequest);
    } catch (java.util.NoSuchElementException notThere) {
      return null; // edit(id) answered "no such record" the Optional way
    }
  }

  /**
   * The id of the record a save edits: the route's, else the posted form's own id (under the
   * editor's key, else under the row's key the drawer was opened with). A drawer's save names no
   * record in its route — it is sent with the listing's (or, for a crud that is a menu entry, the
   * app's) — so there the posted id comes first: read as a record route, the crud's own segment was
   * taken for the id and every save was refused as "no longer exists".
   */
  @SuppressWarnings("unchecked")
  private Object editedId(String idField, HttpRequest httpRequest) {
    Object postedId = null;
    if (httpRequest.runActionRq() != null) {
      var parameters = httpRequest.runActionRq().parameters();
      var posted =
          parameters != null && parameters.get("initiatorState") instanceof java.util.Map<?, ?> m
              ? (java.util.Map<String, Object>) m
              : httpRequest.runActionRq().componentState();
      if (posted != null) {
        postedId = idField != null ? posted.get(idField) : null;
        if (postedId == null) {
          postedId = posted.get(getIdFieldForRow());
        }
      }
    }
    Object raw =
        editInDrawer() && postedId != null
            ? postedId
            : io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor
                .idFromRoute(this, httpRequest);
    if (raw == null) {
      raw = postedId;
    }
    if (raw == null) {
      return null;
    }
    try {
      return toId(String.valueOf(raw));
    } catch (RuntimeException e) {
      return raw;
    }
  }

  @Override
  public Object creationForm(HttpRequest httpRequest) {
    if (!canCreate()) throw new UnsupportedOperationException("not creatable");
    return ((Creatable<Object, Object>) target).creationForm(httpRequest);
  }

  @Override
  public Object create(HttpRequest httpRequest) {
    if (!canCreate()) throw new UnsupportedOperationException("not creatable");
    // a create starts from the creation form: what it does not let the user write keeps the
    // form's own values
    var formClass = creationFormClass();
    var fresh = ((Creatable<Object, Object>) target).creationForm(httpRequest);
    return ClientWritableFields.runWithWritableState(
        httpRequest,
        formClass,
        fresh,
        ClientWritableFields.declaredIdOf(formClass),
        true,
        rq -> ((Creatable<Object, Object>) target).create(rq));
  }

  @Override
  public void deleteAllById(List<Object> selectedIds, HttpRequest httpRequest) {
    if (!canDelete()) throw new UnsupportedOperationException("not deletable");
    ((Deletable<Object>) target).deleteAllById(selectedIds, httpRequest);
  }

  // ── capabilities, from what the listing declares ──────────────────────────

  @Override
  public boolean canView() {
    return target instanceof Navigable<?, ?>;
  }

  @Override
  public boolean canEdit() {
    return target instanceof Editable<?, ?>;
  }

  @Override
  public boolean canCreate() {
    return target instanceof Creatable<?, ?>;
  }

  @Override
  public boolean canDelete() {
    return target instanceof Deletable<?>;
  }

  @Override
  public boolean searchable() {
    return target instanceof Searchable;
  }

  @Override
  public boolean selectionEnabled() {
    // its own say, or what a crud turns it on for: a delete, a bulk button, rows that are dragged
    return target.selectionEnabled() || super.selectionEnabled();
  }

  @Override
  protected boolean listSearchesOnOpening() {
    return target.searchesOnOpening();
  }

  @Override
  public boolean bulkBar() {
    return target.bulkBar();
  }

  @Override
  public boolean infiniteScrolling() {
    return target.infiniteScrolling();
  }

  /** Editable without Navigable = the "editable listing": rows open the editor in a drawer. */
  @Override
  public boolean editInDrawer() {
    return canEdit() && !canView();
  }

  @Override
  public GridLayout gridLayout() {
    return target.gridLayout();
  }

  @Override
  public java.util.List<GridLayout> gridLayouts() {
    return target.gridLayouts();
  }

  // the listing's export switches: the bridge used to answer Listing's defaults (false), so a
  // navigable/editable listing that offered CSV showed no Export button
  @Override
  public boolean csvExportable() {
    return target.csvExportable();
  }

  @Override
  public boolean excelExportable() {
    return target.excelExportable();
  }

  @Override
  public boolean pdfExportable() {
    return target.pdfExportable();
  }

  // ── type reflection over the listing's declarations ───────────────────────

  @Override
  public Class rowClass() {
    return target.rowClass();
  }

  @Override
  public Class filtersClass() {
    return target instanceof Filterable<?> filterable ? filterable.filtersClass() : NoFilters.class;
  }

  @Override
  public Class<?> viewClass() {
    return capabilityClass(Navigable.class, "Detail");
  }

  @Override
  public Class editorClass() {
    return capabilityClass(Editable.class, "Editor");
  }

  @Override
  public Class creationFormClass() {
    return capabilityClass(Creatable.class, "Form");
  }

  @Override
  public Class<?> entityClass() {
    return rowClass();
  }

  @Override
  public Class idClass() {
    for (Class<?> capability : List.of(Navigable.class, Editable.class, Creatable.class)) {
      if (capability.isInstance(target)) {
        var id = genericOrNull(capability, "Id");
        if (id != null) return id;
      }
    }
    if (target instanceof Deletable<?>) {
      var id = genericOrNull(Deletable.class, "Id");
      if (id != null) return id;
    }
    return String.class;
  }

  private Class capabilityClass(Class<?> capability, String param) {
    if (capability.isInstance(target)) {
      var resolved = genericOrNull(capability, param);
      if (resolved != null) return resolved;
    }
    return rowClass();
  }

  private Class genericOrNull(Class<?> capability, String param) {
    try {
      return getGenericClass(target.getClass(), capability, param);
    } catch (RuntimeException e) {
      return null;
    }
  }

  // ── identity & metadata of the underlying listing ─────────────────────────

  @Override
  public String serverSideTypeName() {
    return target.getClass().getName();
  }

  @Override
  public Class<?> metadataSource() {
    return target.getClass();
  }

  @Override
  protected Object stateSource() {
    return target;
  }

  @Override
  public Object behaviourSource() {
    return target;
  }
}
