package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.domain.BasicTypeChecker.isBasic;
import static io.mateu.core.domain.BasicTypeChecker.isBasicArray;
import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.ValueProvider.getValueOrNewInstance;

import io.mateu.core.infra.declarative.NestedLookups;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.ActionDto;
import io.mateu.uidl.annotations.AutoSave;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ActionSupplier;
import io.mateu.uidl.interfaces.ActionHandler;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupOptionsSupplier;
import java.util.*;
import java.util.stream.Stream;

public class ActionMapper {

  private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ActionMapper.class);

  public static List<ActionDto> mapActions(Object serverSideObject, HttpRequest httpRequest) {
    return createActions(serverSideObject, httpRequest).stream()
        .map(action -> mapAction(action, httpRequest))
        .toList();
  }

  /** A record of Mateu's own (core) that wraps a page: its fields are not the page's fields. */
  static boolean isFrameworkWrapper(Object serverSideObject) {
    return serverSideObject != null
        && serverSideObject.getClass().isRecord()
        && serverSideObject.getClass().getName().startsWith("io.mateu.core.")
        && serverSideObject instanceof io.mateu.uidl.interfaces.ComponentTreeSupplier;
  }

  public static List<Action> createActions(Object serverSideObject, HttpRequest httpRequest) {
    List<Action> actions = new ArrayList<>();
    // A framework wrapper record (a definition-only page's SeededYamlPage…) holds plumbing, not a
    // form: its record components (the declared actions, the source catalogue) were harvested as
    // if they were editable list fields — 36 bogus ids like declaredActions_add and
    // nested-form-action-catalog-sources_save on every YAML page, naming internals on the wire.
    var plumbing = isFrameworkWrapper(serverSideObject);
    // actions.add(ActionDto.builder().id("nested-form-action-*").build());
    if (!plumbing) {
      actions.addAll(
          addNestedFormsActions(
              "nested-form-action-", serverSideObject.getClass(), serverSideObject, httpRequest));
      actions.addAll(NestedLookups.actions(serverSideObject, httpRequest));
    }
    // the row buttons (ColumnAction) of a form's own list: unadvertised, the browser dropped the
    // click
    if (!plumbing && io.mateu.core.domain.act.FormGridRowActions.declaredBy(serverSideObject)) {
      actions.add(
          Action.builder()
              .id(io.mateu.core.domain.act.FormGridRowActions.ADVERTISED)
              .validationRequired(false)
              .build());
    }
    if (MetaAnnotations.isPresent(serverSideObject.getClass(), AutoSave.class)) {
      actions.add(Action.builder().id("*").build());
    }
    if (serverSideObject instanceof ActionSupplier hasActions) {
      actions.addAll(hasActions.actions(httpRequest));
    }
    if (serverSideObject instanceof ActionHandler hasActions) {
      actions.addAll(
          hasActions.supportedActions().stream()
              .filter(
                  actionId -> actions.stream().noneMatch(action -> action.id().equals(actionId)))
              .map(actionId -> Action.builder().id(actionId).build())
              .toList());
    }
    actions.addAll(
        Arrays.stream(
                serverSideObject
                    .getClass()
                    .getAnnotationsByType(io.mateu.uidl.annotations.Action.class))
            .map(ActionMapper::mapToAction)
            .toList());

    List<Action> fieldActions =
        plumbing ? List.of() : FieldActionCollector.collect(serverSideObject);

    // an audited view's History button (on its listing toolbar) dispatches "history": advertise it,
    // or the client never sends it (a crud's CrudActionsBuilder already does)
    if (serverSideObject instanceof io.mateu.uidl.interfaces.Auditable
        && actions.stream().noneMatch(action -> "history".equals(action.id()))) {
      actions.add(Action.builder().id("history").build());
    }
    if (serverSideObject instanceof LookupOptionsSupplier) {
      actions.add(Action.builder().id("search-*").build());
    }
    // the header's record switcher dispatches this action when the user picks an entry
    if (serverSideObject instanceof io.mateu.uidl.interfaces.RecordSwitcherSupplier) {
      actions.add(
          Action.builder()
              .id(io.mateu.uidl.interfaces.RecordSwitcherSupplier.ACTION_ID)
              .validationRequired(false)
              .build());
    }

    actions.addAll(
        Stream.concat(
                fieldActions.stream(),
                Arrays.stream(
                        serverSideObject
                            .getClass()
                            .getAnnotationsByType(io.mateu.uidl.annotations.Action.class))
                    .map(ActionMapper::mapToAction))
            .filter(method -> actions.stream().noneMatch(action -> action.id().equals(action.id())))
            .toList());

    if (serverSideObject instanceof ActionHandler actionHandler) {
      actions.addAll(
          actionHandler.supportedActions().stream()
              .filter(
                  actionId -> actions.stream().noneMatch(action -> action.id().equals(actionId)))
              .map(actionId -> Action.builder().id(actionId).build())
              .toList());
    }

    if (Boolean.TRUE.equals(httpRequest.getAttribute("new"))) {
      actions.add(Action.builder().id("create").validationRequired(true).bubble(true).build());
    }
    if (Boolean.TRUE.equals(httpRequest.getAttribute("edit"))) {
      actions.add(Action.builder().id("save").validationRequired(true).bubble(true).build());
    }
    // a crud's routed creation / edit form: the editor's own @Buttons bubble to the crud with the
    // form's values, like create / save (see EditorButtons)
    if (Boolean.TRUE.equals(httpRequest.getAttribute("new"))
        || Boolean.TRUE.equals(httpRequest.getAttribute("edit"))) {
      actions.addAll(
          io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.EditorButtons.actions(
              Boolean.TRUE.equals(httpRequest.getAttribute("new")), serverSideObject));
    }

    actions.addAll(fieldActions);

    // @RestData: a synthetic action carrying the client-side REST descriptor, fired on load by the
    // OnLoad trigger TriggerMapper adds — so the screen's initial data is fetched client-side and
    // merged into the form state (reuses the @RestAction fetch+merge machinery).
    var restData =
        MetaAnnotations.find(serverSideObject.getClass(), io.mateu.uidl.annotations.RestData.class);
    if (restData != null) {
      actions.add(
          Action.builder()
              .id(RestDataSupport.RESTDATA_ACTION_ID)
              .validationRequired(false)
              .restAction(RestDataSupport.restActionOf(restData))
              .build());
    } else if (httpRequest.getAttribute("_routeData")
        instanceof io.mateu.uidl.data.RestDataSource routeData) {
      // The route (routes.yaml) declares its `data` source by ref — advertise the same synthetic
      // __restdata__ action so the client fetches it and merges it into the state.
      actions.add(
          Action.builder()
              .id(RestDataSupport.RESTDATA_ACTION_ID)
              .validationRequired(false)
              .restAction(RestDataSupport.restActionOf(routeData))
              .build());
    }

    // Proxy mode (@RestOptions/@RestListing/@RestAction/@RestData with proxy=true): advertise the
    // reserved __restfetch__ action so the renderer can route the fetch through the Mateu server
    // (the server resolves the declared source, injects ${secret.X} and fetches server-side).
    if (RestDataSupport.hasProxySource(serverSideObject)) {
      actions.add(Action.builder().id(RestDataSupport.RESTFETCH_ACTION_ID).build());
    }

    actions.addAll(triggeredActions(serverSideObject, httpRequest));

    // One entry per id: the collectors above overlap (an @Action method is both a field action
    // and a declared one), and a repeated id only made the wire longer. The FIRST entry wins, so
    // the flags of the most specific declaration are the ones the client sees.
    var seen = new java.util.HashSet<String>();
    var restricted = restrictedMembers(serverSideObject, httpRequest);
    var advertised =
        actions.stream()
            .filter(action -> seen.add(action.id()))
            .filter(action -> !restricted.contains(memberNameOf(action.id())))
            .toList();
    // a crud's record page: the record's own @Toolbar buttons bubble to the crud, which re-renders
    // the page with the record's answer (see RecordToolbarActions)
    var bubbling =
        io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.RecordToolbarActions
            .bubbling(serverSideObject, advertised, httpRequest);
    if (bubbling.isEmpty()) {
      return advertised;
    }
    var all = new ArrayList<>(advertised);
    bubbling.stream().filter(action -> seen.add(action.id())).forEach(all::add);
    return all;
  }

  /**
   * The action methods / button fields of the view (and, for a crud, of the class its behaviour
   * comes from) that an {@code @EyesOnly} hides from this caller. Invoking one is refused anyway
   * ({@code ActionMethods}); not advertising it keeps its id off the wire, so neither the browser
   * nor an agent (MCP lists the advertised actions) is told it exists.
   */
  private static java.util.Set<String> restrictedMembers(Object view, HttpRequest httpRequest) {
    var restricted = new HashSet<String>();
    var classes = new java.util.LinkedHashSet<Class<?>>();
    classes.add(view.getClass());
    if (view instanceof io.mateu.core.infra.declarative.orchestrators.crud.Crud<?, ?, ?, ?, ?, ?> c
        && c.behaviourSource() != null) {
      classes.add(c.behaviourSource().getClass());
    }
    for (var type : classes) {
      for (var method :
          io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods(type)) {
        if (!io.mateu.core.domain.Authorizer.isVisible(method, httpRequest)) {
          restricted.add(method.getName());
        }
      }
      for (var field : getAllFields(type)) {
        if ((MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Button.class)
                || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Toolbar.class))
            && !io.mateu.core.domain.Authorizer.isVisible(field, httpRequest)) {
          restricted.add(field.getName());
        }
      }
    }
    return restricted;
  }

  /** The member an action id dispatches to: the id itself, or a crud row/view action's method. */
  private static String memberNameOf(String actionId) {
    if (actionId == null) return null;
    for (var prefix : List.of("action-on-row-", "action-on-view-")) {
      if (actionId.startsWith(prefix)) return actionId.substring(prefix.length());
    }
    return actionId;
  }

  /**
   * The actions this view's OWN triggers name — an {@code @Trigger}'s action, a
   * {@code @SubscribeTo}'s, a {@code TriggersSupplier}'s — that it has an action method for. The
   * browser only sends an action the component advertises, so a trigger pointing at a plain public
   * method (the documented convention: "actions are public methods") fired, bubbled out unclaimed
   * and was lost: an OnLoad that never loaded, a subscription that never heard. The same rule as
   * the component-tree ids ({@link TreeActionHarvester}): only ids with a handler method are
   * advertised, exactly what the server will then run.
   */
  private static List<Action> triggeredActions(Object view, HttpRequest httpRequest) {
    List<io.mateu.uidl.fluent.Trigger> triggers;
    try {
      triggers = TriggerMapper.createTriggers(view, httpRequest);
    } catch (RuntimeException e) {
      return List.of();
    }
    var ids = new LinkedHashSet<String>();
    for (var trigger : triggers) {
      ids.add(trigger.actionId());
      if (trigger instanceof io.mateu.uidl.fluent.OnSuccessTrigger t) {
        ids.add(t.calledActionId());
      }
      if (trigger instanceof io.mateu.uidl.fluent.OnErrorTrigger t) {
        ids.add(t.calledActionId());
      }
    }
    ids.removeIf(id -> id == null || id.isBlank());
    if (ids.isEmpty()) {
      return List.of();
    }
    var handled = new HashSet<String>();
    for (var method :
        io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods(view.getClass())) {
      if (ids.contains(method.getName())
          && io.mateu.core.application.security.ActionMethods.isHandler(method, view.getClass())) {
        handled.add(method.getName());
      }
    }
    return ids.stream()
        .filter(handled::contains)
        .map(id -> Action.builder().id(id).build())
        .toList();
  }

  private static List<? extends Action> addNestedFormsActions(
      String prefix,
      Class<?> serverSideObjectType,
      Object serverSideObject,
      HttpRequest httpRequest) {
    var visiting = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
    visiting.add(serverSideObject);
    return addNestedFormsActions(
        prefix, serverSideObjectType, serverSideObject, httpRequest, 0, visiting);
  }

  private static List<? extends Action> addNestedFormsActions(
      String prefix,
      Class<?> serverSideObjectType,
      Object serverSideObject,
      HttpRequest httpRequest,
      int depth,
      java.util.Set<Object> visiting) {
    List<Action> actions = new ArrayList<>();
    getAllFields(serverSideObjectType).stream()
        .filter(
            field ->
                !java.lang.reflect.Modifier.isTransient(field.getModifiers())
                    && !isBasic(field.getType())
                    && !field.getType().isEnum()
                    && !List.class.isAssignableFrom(field.getType())
                    && !Map.class.isAssignableFrom(field.getType())
                    && !Amount.class.equals(field.getType())
                    && !Status.class.equals(field.getType())
                    && !isBasicArray(field.getType())
                    // a @Menu field is navigation, not a nested form: its screen's actions (and
                    // their keyboard shortcuts) belong to that screen, not to the app shell
                    && !io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                        field, io.mateu.uidl.annotations.Menu.class)
                    // a component held by a field (a dashboard panel's Text, a Callable island)
                    // renders as itself, not as a nested form: its record components (a Text's
                    // `variants` list…) are not editable lists of the page
                    && !io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder(
                        field)
                    // below the view, only what the runner may descend into (never an injected
                    // collaborator nor a library type)
                    && (depth == 0
                        || (!java.lang.reflect.Modifier.isStatic(field.getModifiers())
                            && !io.mateu.core.application.security.WireTypes.isInjected(field)
                            && !field.getType().isInterface()
                            && !io.mateu.core.application.security.WireTypes.isDeniedPackage(
                                field.getType().getName()))))
        .forEach(
            field -> {
              List<Action> nestedFormActions = new ArrayList<>();

              var nestedFormType = field.getType();
              // An interface/abstract field (an injected collaborator like ObjectProvider,
              // a repository…) cannot be instantiated as a nested form: only walk it when
              // it already holds a value.
              Object nestedForm;
              if (nestedFormType.isInterface()
                  || java.lang.reflect.Modifier.isAbstract(nestedFormType.getModifiers())) {
                nestedForm =
                    io.mateu.core.infra.reflection.read.ValueProvider.getValue(
                        field, serverSideObject);
                if (nestedForm == null) {
                  return;
                }
              } else if (depth == 0) {
                nestedForm = getValueOrNewInstance(field, serverSideObject, httpRequest);
              } else {
                // below the view, a null field whose type cannot be built (a library object the
                // view's collaborator holds, with a constructor that refuses its defaults) is not
                // a nested form: skip it rather than fail the whole page
                try {
                  nestedForm = getValueOrNewInstance(field, serverSideObject, httpRequest);
                } catch (RuntimeException e) {
                  log.debug(
                      "Not a nested form: {}.{} cannot be built ({})",
                      field.getDeclaringClass().getName(),
                      field.getName(),
                      e.toString());
                  return;
                }
              }

              if (nestedForm instanceof ActionSupplier hasActions) {
                nestedFormActions.addAll(hasActions.actions(httpRequest));
              }
              if (nestedForm instanceof ActionHandler hasActions) {
                nestedFormActions.addAll(
                    hasActions.supportedActions().stream()
                        .filter(
                            actionId ->
                                nestedFormActions.stream()
                                    .noneMatch(action -> action.id().equals(actionId)))
                        .map(actionId -> Action.builder().id(actionId).build())
                        .toList());
              }
              nestedFormActions.addAll(
                  Arrays.stream(
                          nestedFormType.getAnnotationsByType(
                              io.mateu.uidl.annotations.Action.class))
                      .map(ActionMapper::mapToAction)
                      .toList());

              List<Action> fieldActions = FieldActionCollector.collect(nestedForm);

              if (nestedForm instanceof LookupOptionsSupplier) {
                nestedFormActions.add(Action.builder().id("search-*").build());
              }

              nestedFormActions.addAll(
                  Stream.concat(
                          fieldActions.stream(),
                          Arrays.stream(
                                  nestedFormType.getAnnotationsByType(
                                      io.mateu.uidl.annotations.Action.class))
                              .map(ActionMapper::mapToAction))
                      .filter(
                          method ->
                              nestedFormActions.stream()
                                  .noneMatch(action -> action.id().equals(action.id())))
                      .toList());

              if (nestedForm instanceof ActionHandler actionHandler) {
                nestedFormActions.addAll(
                    actionHandler.supportedActions().stream()
                        .filter(
                            actionId ->
                                nestedFormActions.stream()
                                    .noneMatch(action -> action.id().equals(actionId)))
                        .map(actionId -> Action.builder().id(actionId).build())
                        .toList());
              }
              // the nested form's own nested forms, at any depth: a sub-tab's action bar
              // (nested-form-action-conditions-prices-applyRate) is advertised like a first-level
              // one
              if (depth < MAX_NESTED_FORM_DEPTH && nestedForm != null && visiting.add(nestedForm)) {
                try {
                  nestedFormActions.addAll(
                      addNestedFormsActions(
                          "", nestedForm.getClass(), nestedForm, httpRequest, depth + 1, visiting));
                } finally {
                  visiting.remove(nestedForm);
                }
              }
              actions.addAll(
                  nestedFormActions.stream()
                      .map(action -> action.withId(field.getName() + "-" + action.id()))
                      .toList());
            });
    return actions.stream().map(action -> action.withId(prefix + action.id())).toList();
  }

  /** How deep nested forms are walked for their actions (a cycle stops sooner). */
  private static final int MAX_NESTED_FORM_DEPTH = 6;

  private static Action mapToAction(io.mateu.uidl.annotations.Action annotation) {
    return ActionDtoMapper.mapToAction(annotation);
  }

  public static ActionDto mapAction(
      Action action, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return ActionDtoMapper.mapAction(action, httpRequest);
  }
}
