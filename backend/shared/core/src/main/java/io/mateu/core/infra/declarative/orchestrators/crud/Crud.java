package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.core.infra.declarative.orchestrators.MultiView;
import io.mateu.core.infra.declarative.orchestrators.OrchestrationResult;
import io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.*;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.*;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Experimental;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.SplitCrud;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.GridContent;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.AppLayout;
import io.mateu.uidl.fluent.GridLayout;
import io.mateu.uidl.fluent.ToolbarButtons;
import io.mateu.uidl.fluent.Trigger;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.*;
import java.util.List;

public abstract class Crud<View, Editor, CreationForm, Filters, Row, IdType> extends MultiView
    implements Listing<Row>,
        Searchable,
        Filterable<Filters>,
        Navigable<View, IdType>,
        Editable<Editor, IdType>,
        Creatable<CreationForm, IdType>,
        Deletable<IdType>,
        StateSupplier {

  // static: the resolvers and handlers are stateless, and as instance List fields the action
  // collector read them as editable grid fields — advertising routeResolvers_create,
  // actionHandlers_move-up… (24 bogus actions) on every crud
  private static final List<CrudOrchestratorRouteResolver> routeResolvers =
      List.of(
          new MediatorRouteResolver(),
          new NewRouteResolver(),
          new EditRouteResolver(),
          new ListRouteResolver(),
          new ViewRouteResolver());
  private static final List<CrudOrchestratorActionHandler> actionHandlers =
      List.of(
          new SearchActionHandler(),
          new NavigateToViewActionHandler(),
          new CancelToListActionHandler(),
          new NewActionHandler(),
          new PersistActionHandler(),
          new DeleteEditActionHandler(),
          new RestoreDeletedActionHandler(),
          new EditActionHandler(),
          new ActionOnRowActionHandler(),
          new ActionOnViewActionHandler(),
          new ActionOnEditorActionHandler(),
          new UpdateRowActionHandler());

  @Override
  protected OrchestrationResult resolveInternalRoute(String route, HttpRequest httpRequest) {
    for (CrudOrchestratorRouteResolver routeResolver : routeResolvers) {
      if (routeResolver.supports(route, httpRequest, this)) {
        return routeResolver.resolve(route, httpRequest, this);
      }
    }
    throw new UnsupportedOperationException(
        route + " not supported by " + getClass().getSimpleName());
  }

  /**
   * Everything but the listing exports: {@code export-csv/-excel/-pdf} belong to
   * ExportActionRunner, which exports any Listing (a crud is one). Claiming them here sent them to
   * the crud's own handlers, which do not know them.
   */
  @Override
  public boolean supportsAction(String actionId) {
    if (actionId != null && actionId.startsWith("export-")) return false;
    return super.supportsAction(actionId);
  }

  /** Answers built here (a drawer's form, a re-rendered listing) speak the app's language. */
  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest) {
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.within(
        httpRequest, () -> handleActionInContext(actionId, httpRequest));
  }

  private Object handleActionInContext(String actionId, HttpRequest httpRequest) {
    return ListingOwnActions.searchingTheListing(answerTo(actionId, httpRequest));
  }

  private Object answerTo(String actionId, HttpRequest httpRequest) {
    for (CrudOrchestratorActionHandler actionHandler : actionHandlers) {
      if (actionHandler.supports(actionId, httpRequest, this)) {
        var output = actionHandler.handleAction(actionId, httpRequest, this);

        if (output instanceof CrudActionResult result) {
          output = CrudActionResultAssembler.assemble(result, this, httpRequest);
        }
        if (OptimisticLock.fromConflictDialog(httpRequest)) {
          // a conflict-dialog button: whatever it answers, the dialog it was pressed in closes
          // (it is the topmost overlay — an edit drawer under it is closed, or not, by the answer)
          var closing = new java.util.ArrayList<Object>();
          closing.add(io.mateu.uidl.data.UICommand.closeModal());
          if (output instanceof java.util.Collection<?> many) {
            closing.addAll(many);
          } else if (output != null) {
            closing.add(output);
          }
          return closing;
        }

        return output;
      }
    }
    // an action of the class itself, called by its own name: an undoable toast's Undo, a dialog's
    // button, a component of the page
    if (ListingOwnActions.names(behaviourSource(), actionId)) {
      return answerTo(ListingOwnActions.PREFIX + actionId, httpRequest);
    }
    // an id no handler claims is wire input naming nothing: refused (403, one WARN line) like an
    // unknown action anywhere else — not an application error with a stack trace and a reference
    throw io.mateu.core.application.security.ActionMethods.noSuchAction(getClass(), actionId);
  }

  @io.mateu.uidl.annotations.Internal
  public Object list(HttpRequest httpRequest) {
    return this;
  }

  /**
   * The bulk buttons of the listing toolbar: one per {@code @ListToolbarButton} method, wearing the
   * appearance its {@code @Toolbar} declares (see {@link ToolbarButtons}) and ordered by
   * {@code @Toolbar(order)} — reflection does not guarantee method order, so a toolbar of more than
   * one button needs a way to fix it.
   */
  @io.mateu.uidl.annotations.Internal
  public void addButtonsToList(List<UserTrigger> toolbar) {
    addButtonsToList(toolbar, null);
  }

  /**
   * The bulk buttons of the listing toolbar for this request: a method restricted by an {@code
   * EyesOnly} the caller does not satisfy is left out (it is refused on invocation anyway).
   */
  @io.mateu.uidl.annotations.Internal
  public void addButtonsToList(List<UserTrigger> toolbar, HttpRequest httpRequest) {
    getAllMethods(behaviourSource().getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, ListToolbarButton.class))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .sorted(
            java.util.Comparator.comparingInt(
                method -> ToolbarButtons.orderOf(MetaAnnotations.find(method, Toolbar.class))))
        .forEach(
            method ->
                toolbar.add(
                    io.mateu.core.domain.ActionEnablement.decorate(
                        ToolbarButtons.listToolbarButton(
                            "action-on-row-" + method.getName(),
                            io.mateu.core.domain.out.componentmapper.FieldMetadataExtractor
                                .getLabel(method),
                            MetaAnnotations.find(method, Toolbar.class),
                            MetaAnnotations.find(method, ListToolbarButton.class),
                            MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class)),
                        method,
                        httpRequest)));
    toolbar.addAll(ListingOwnActions.toolbar(behaviourSource(), httpRequest));
  }

  public boolean readOnly() {
    return CrudOrchestratorMetadata.readOnly(this);
  }

  /**
   * When true, "New" and row editing open the CRUD form in a {@link io.mateu.uidl.data.Drawer}
   * sliding over the listing (the Redwood "Create and Edit - Drawer" template) instead of
   * navigating to the {@code /new} — {@code /{id}/edit} routes: the listing stays mounted, the
   * listing's first column opens the edit drawer directly (no separate view page in this mode),
   * saving persists, closes the drawer and re-renders the refreshed listing, and cancelling just
   * closes the drawer.
   */
  public boolean editInDrawer() {
    return false;
  }

  /**
   * When true the record's page ({@code /orders/7}) is its EDIT form — Save and Reload in its
   * toolbar, the unsaved-changes guard on, no {@code /edit} hop (design A1). Opt-in: by default
   * {@code @RecordPage(editInPlace = true)} on the crud (or the listing it bridges), else false.
   * Needs the crud to edit ({@link #canEdit()}); a drawer crud ({@link #editInDrawer()}) keeps its
   * drawer.
   */
  @io.mateu.uidl.annotations.Experimental("edit-in-place record pages (since 3.0.23)")
  public boolean editInPlace() {
    var page =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            metadataSource(), io.mateu.uidl.annotations.RecordPage.class);
    return page != null && page.editInPlace();
  }

  /** Whether the record page is drawn as its edit form ({@link #editInPlace()} and it may edit). */
  public final boolean recordPageEdits() {
    return editInPlace() && !editInDrawer() && canEdit() && !readOnly();
  }

  /** Width of the create/edit drawer when {@link #editInDrawer()} is on. */
  public String editDrawerWidth() {
    return "36rem";
  }

  /**
   * Event emitted when the {@link #editInDrawer()} drawer saves: closing the drawer dispatches it
   * and the listing (subscribed via {@code CrudTriggersBuilder}) re-runs its search in place.
   */
  public static final String SAVED_IN_DRAWER_EVENT = "mateu-crud:saved-in-drawer";

  /**
   * Emitted after an action changed the listing's rows in place (a delete, a bulk/row action):
   * every crud listing subscribes to it and re-runs its search. A RunAction aimed at the listing by
   * id cannot do it — the listing's component id is composed in the browser (from the route and the
   * type), so the id the server guessed matched nothing and the deleted rows stayed on screen until
   * a reload.
   */
  public static final String LISTING_CHANGED_EVENT = "mateu-crud:listing-changed";

  /** The view name of the listing: what {@link MultiView#route()} says while it is on screen. */
  public static final String LIST_VIEW = "list";

  /**
   * Whether this orchestrator route is the listing: its view name, the {@code /list} an action
   * navigated back to, or the bare mount ({@code ""}, what the first load leaves before the listing
   * view is resolved). Everything else names a record page ({@code new}, {@code edit}, {@code
   * view}).
   */
  @io.mateu.uidl.annotations.Internal
  public static boolean isListingRoute(String route) {
    return route == null || route.isBlank() || LIST_VIEW.equals(route) || "/list".equals(route);
  }

  /**
   * This crud's built-in affordances (the Redwood collection-container / create-edit-drawer {@code
   * displayOptions}): the New and Delete buttons ({@code on}/{@code off}/{@code disabled} on top of
   * the capability gates), the edit drawer's "Save and next" (default {@code off}) and its error
   * banner (default {@code on}). Override to switch them — e.g. {@code
   * CrudDisplay.defaults().toBuilder().create(canWrite ? Toggle.on : Toggle.disabled).build()}.
   */
  @Experimental("archetype display options (since 3.0)")
  public io.mateu.uidl.data.CrudDisplay display() {
    return io.mateu.uidl.data.CrudDisplay.defaults();
  }

  /**
   * The id of the row that follows {@code currentId} in the listing, for the edit drawer's "Save
   * and next" — or null when it was the last one (the drawer then closes as after a plain save).
   * The default walks the first 1000 rows of an unfiltered search in the listing's own order;
   * override it to follow the user's current filters/sort or to page through a large table.
   */
  @Experimental("save and next (since 3.0)")
  public Object nextIdAfter(Object currentId, HttpRequest httpRequest) {
    if (currentId == null) {
      return null;
    }
    try {
      Object filters = null;
      try {
        var filtersClass = filtersClass();
        if (filtersClass != null) {
          filters = filtersClass.getDeclaredConstructor().newInstance();
        }
      } catch (ReflectiveOperationException | RuntimeException noDefaultFilters) {
        // a filters type without a no-arg constructor: search without one
      }
      var data =
          search(
              new io.mateu.uidl.data.SearchRequest(
                  "", filters, List.of(), new io.mateu.uidl.data.Pageable(0, 1000, List.of())),
              httpRequest);
      if (data == null || data.page() == null || data.page().content() == null) {
        return null;
      }
      var idField = getIdFieldForRow();
      var current = String.valueOf(currentId);
      boolean found = false;
      for (Object row : data.page().content()) {
        var id = CrudRowIds.idOf(row, idField);
        if (found) {
          return id;
        }
        found = id != null && current.equals(String.valueOf(id));
      }
      return null;
    } catch (RuntimeException cannotWalk) {
      return null;
    }
  }

  /**
   * Persists one row edited in place in the listing grid (class-level {@code @InlineEditing}).
   * {@code AutoCrud}/{@code FilteredAutoCrud} implement it through the {@code CrudStore}; other
   * cruds must override it to support inline editing.
   */
  public Object updateRow(java.util.Map<String, Object> row, HttpRequest httpRequest) {
    throw new UnsupportedOperationException(
        "inline row editing not supported by " + getClass().getSimpleName());
  }

  public Class<?> viewClass() {
    return getGenericClass(this.getClass(), Crud.class, "View");
  }

  public String title() {
    return CrudOrchestratorMetadata.title(this);
  }

  @io.mateu.uidl.annotations.Internal
  public String getStyleForList(List<GridContent> columns) {
    return CrudOrchestratorMetadata.getStyleForList(this, columns);
  }

  public boolean searchable() {
    return true;
  }

  /**
   * Whether the listing's rows carry a selection box. Only when something uses the selection: the
   * Delete button, a bulk {@code @ListToolbarButton} or dragging rows ({@code @DragRows}) — an
   * {@code @NotDeletable} crud with none of them used to show checkboxes that did nothing.
   */
  public boolean selectionEnabled() {
    return CrudWriteGate.mayDelete(this)
        || ListingSummarySpec.dragTypeOf(metadataSource()) != null
        || getAllMethods(behaviourSource().getClass()).stream()
            .anyMatch(
                method ->
                    MetaAnnotations.isPresent(method, ListToolbarButton.class)
                        || ListingOwnActions.needsRows(method));
  }

  public String newLabel() {
    return "New";
  }

  public String saveLabel() {
    return "Save";
  }

  /** The edit drawer's "Save and next" label (see {@link #display()}). */
  @Experimental("save and next (since 3.0)")
  public String saveAndNextLabel() {
    return "Save and next";
  }

  public String cancelLabel() {
    return "Cancel";
  }

  /** The label of an edit-in-place record page's Reload ({@link #editInPlace()}). */
  @io.mateu.uidl.annotations.Experimental("edit-in-place record pages (since 3.0.23)")
  public String reloadLabel() {
    return "Reload";
  }

  public String deleteLabel() {
    return "Delete";
  }

  public String editLabel() {
    return "Edit";
  }

  /**
   * The label of the "Add another" affordance a successful create offers in its confirmation toast
   * (it starts the next record). It is not on the view of an existing record.
   */
  public String addAnotherLabel() {
    return "Add another";
  }

  public String backToListLabel() {
    return "Back to list";
  }

  public String importLabel() {
    return "Import";
  }

  public String historyLabel() {
    return "History";
  }

  /** The id type, read off the concrete subclass's {@code extends Crud<...>} signature. */
  public Class<IdType> idClass() {
    return getGenericClass(this.getClass(), Crud.class, "IdType");
  }

  /**
   * Maps the raw id from the route into the typed {@code IdType} used to look the row up. The
   * default converts the string automatically when the id is a string (or a supertype of it), a
   * well-known scalar ({@code Integer}, {@code Long}, {@code UUID}, an enum, …) or a type with a
   * single-{@code String} constructor; for any other id type it throws, asking the crud to override
   * this method. Override it too whenever the route id needs decoding/normalising before the
   * lookup.
   */
  /**
   * Whether a delete here can be undone: the crud (or, bridged, its listing) declares {@link
   * io.mateu.uidl.interfaces.Restorable}. Then Delete asks for no confirmation and answers an
   * undoable toast instead (W-V-DELETE-FEEDBACK).
   */
  @io.mateu.uidl.annotations.Internal
  public boolean restorable() {
    return behaviourSource() instanceof io.mateu.uidl.interfaces.Restorable<?>;
  }

  /**
   * Brings deleted records back through the declared {@link io.mateu.uidl.interfaces.Restorable}.
   */
  @io.mateu.uidl.annotations.Internal
  @SuppressWarnings("unchecked")
  public void restoreDeleted(List<IdType> ids, HttpRequest httpRequest) {
    ((io.mateu.uidl.interfaces.Restorable<IdType>) behaviourSource())
        .restoreAllById(ids, httpRequest);
  }

  @SuppressWarnings("unchecked")
  public IdType toId(String id) {
    return (IdType) CrudIdConverter.convert(id, idClass(), getClass());
  }

  /**
   * Whether the crud says it has no filters ({@code FilteredAutoCrud<NoFilters, …>}): it offers
   * none to the user. {@link #filtersClass()} still answers the class its search binds, so a value
   * the page fixes (a record's id, for a {@code @Subresource}) keeps filtering its rows.
   */
  public final boolean declaresNoFilters() {
    return io.mateu.uidl.data.NoFilters.class.equals(
        getGenericClass(this.getClass(), Crud.class, "Filters"));
  }

  public Class<Filters> filtersClass() {
    return getGenericClass(this.getClass(), Crud.class, "Filters");
  }

  public Class<Row> rowClass() {
    return getGenericClass(this.getClass(), Crud.class, "Row");
  }

  public GridLayout gridLayout() {
    return GridLayout.auto;
  }

  /**
   * The layouts the user may switch the results between (see {@link
   * io.mateu.uidl.interfaces.Listing#gridLayouts()}); none by default.
   */
  public java.util.List<GridLayout> gridLayouts() {
    return java.util.List.of();
  }

  public Class<?> entityClass() {
    return getGenericClass(this.getClass(), Crud.class, "EntityType");
  }

  public String getStyleForView() {
    return CrudOrchestratorMetadata.getStyleForView(this);
  }

  /**
   * The editor form class. Defaults to the {@code Editor} type argument read off the concrete
   * subclass's {@code extends Crud<...>} signature — override only when it can't be derived
   * reflectively (e.g. {@link FilteredAutoCrud}, whose editor is the entity itself).
   */
  public Class<Editor> editorClass() {
    return getGenericClass(this.getClass(), Crud.class, "Editor");
  }

  /**
   * The creation form class. Defaults to the {@code CreationForm} type argument read off the
   * concrete subclass's {@code extends Crud<...>} signature — override only when it can't be
   * derived reflectively.
   */
  public Class<CreationForm> creationFormClass() {
    return getGenericClass(this.getClass(), Crud.class, "CreationForm");
  }

  /** Field of {@code Row} holding the id; defaults to the {@code @PrimaryKey}/{@code id} field. */
  public String getIdFieldForRow() {
    return CrudAdapterHelper.getIdField(rowClass());
  }

  /**
   * Capability switches consulted by the route resolvers, action handlers and button builders.
   * Always on for a {@code Crud} subclass (it declares every capability); the capability bridge
   * narrows them to what the underlying listing actually implements. Use the {@code @Not*}
   * annotations / {@code readOnly()} for per-crud restrictions, as before.
   */
  public boolean canView() {
    return true;
  }

  public boolean canEdit() {
    return true;
  }

  public boolean canCreate() {
    return true;
  }

  public boolean canDelete() {
    return true;
  }

  /** Class whose annotations (@Title/@ReadOnly/@Style/@Not*…) describe this crud. */
  @io.mateu.uidl.annotations.Internal
  public Class<?> metadataSource() {
    return getClass();
  }

  /** Instance whose fields are serialized as the listing page state. */
  @io.mateu.uidl.annotations.Internal
  protected Object stateSource() {
    return this;
  }

  /**
   * Instance whose METHODS and interfaces define the crud's extra behaviour —
   * {@code @ListToolbarButton}/{@code @Toolbar}/{@code @ViewToolbarButton}/{@code @GroupAction}
   * methods, {@code UploadEnabled}/{@code Auditable} — and on which row/view methods are invoked.
   * The capability bridge points it at the underlying listing.
   */
  @io.mateu.uidl.annotations.Internal
  public Object behaviourSource() {
    return this;
  }

  @Override
  public List<String> supportedActions() {
    return List.of();
  }

  @Override
  public List<Action> actions(HttpRequest httpRequest) {
    return CrudActionsBuilder.buildActions(this, httpRequest);
  }

  @Override
  public List<Trigger> triggers(String viewName, HttpRequest httpRequest) {
    return CrudTriggersBuilder.build(this, viewName, httpRequest);
  }

  @Override
  protected AppLayout layout() {
    return split() ? AppLayout.SPLIT : super.layout();
  }

  /** {@link SplitCrud}, on this crud or on the listing behind it (a capability listing's class). */
  public boolean split() {
    return MetaAnnotations.isPresent(metadataSource(), SplitCrud.class);
  }

  @Override
  public Object state(HttpRequest httpRequest) {
    // like any other view's: without what the caller may not read of it
    @SuppressWarnings("unchecked")
    var map =
        new java.util.LinkedHashMap<>(
            (java.util.Map<String, Object>)
                io.mateu.core.domain.ComponentState.readable(
                    stateSource(),
                    io.mateu.core.infra.declarative.FormViewModel.toMap(stateSource()),
                    httpRequest));
    if (stateSource() != this) {
      // the state is another object's (the capability bridge's listing): this crud's own routing
      // still has to travel, or the nested view never learns which record was asked for
      map.putAll(routingState());
    }
    var route = httpRequest.runActionRq().route();
    if (route.contains("?")) {
      var params = route.substring(route.indexOf("?") + 1);
      var tokens = params.split("&");
      for (var token : tokens) {
        var key = token.substring(0, token.indexOf("="));
        var value = token.substring(token.indexOf("=") + 1);
        map.put(key, value);
      }
    }
    return map;
  }

  /**
   * The CRUD mediator carries its own load trigger, on the listing view only (CrudTriggersBuilder).
   */
  @Override
  public boolean searchesOnOpening() {
    return false;
  }

  /** Whether that trigger runs the search as the list opens, or waits for the user's query. */
  protected boolean listSearchesOnOpening() {
    return true;
  }
}
