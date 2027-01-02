package io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers;

import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.domain.out.fragmentmapper.mappers.FieldActionCollector;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.RestAction;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ButtonGroup;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ToolbarButtons;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Method;
import java.util.HashSet;
import java.util.List;
import org.reactivestreams.Publisher;

/**
 * The record's own {@code @Toolbar} methods on a crud's record page (its view route).
 *
 * <p>Their buttons BUBBLE to the crud as {@code action-on-view-<method>}, like a
 * {@code @ViewToolbarButton}: the crud rebuilds the record from the page's values, runs the method
 * on it and, when the method answers the record ({@code return this}, or a list of it and messages)
 * re-renders the record page in place — the crud's header and toolbar and the record's {@code
 * DetailContentSupplier} content (see {@code ActionOnViewActionHandler}). Run against the record on
 * its own, its answer replaced the page with a bare reflected form of the record: no Back to list
 * or Edit, and none of its custom content.
 *
 * <p>A method the browser calls itself ({@code @RestAction}) or that streams its answer ({@code
 * Flux}) keeps its plain id: it is not answered with the page.
 */
@io.mateu.uidl.annotations.Internal
public final class RecordToolbarActions {

  /** The id prefix the crud dispatches a record page's button by. */
  public static final String PREFIX = "action-on-view-";

  /** Request attribute: the record a crud's record page is being drawn for. */
  public static final String RECORD_PAGE = "_mateuCrudRecordPage";

  /** Request attribute: the class whose {@code @ViewToolbarButton} methods lead that page. */
  public static final String CRUD_CLASS = "_mateuCrudRecordPageCrud";

  /** Request attribute: the page draws the record's {@code @Button}s too (see {@link #buttons}). */
  public static final String WITH_BUTTONS = "_mateuCrudRecordPageButtons";

  private RecordToolbarActions() {}

  /**
   * The record's own {@code @Button}s, under its page. Where the record has an edit form they are
   * that form's ({@link EditorButtons}); where it has none — a listing that only opens its rows —
   * this page is the only one they have, and they were shown nowhere.
   */
  static List<io.mateu.uidl.fluent.UserTrigger> buttons(
      Object record,
      io.mateu.core.infra.declarative.orchestrators.crud.Crud orchestrator,
      HttpRequest httpRequest) {
    if (record == null || orchestrator.canEdit()) {
      return List.of();
    }
    httpRequest.setAttribute(WITH_BUTTONS, true);
    var bubbling = new HashSet<String>();
    for (var method : getAllMethods(record.getClass())) {
      if (MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Button.class)
          && bubbles(method)) {
        bubbling.add(method.getName());
      }
    }
    return EditorButtons.renamed(
        record, id -> bubbling.contains(id) ? PREFIX + id : id, httpRequest);
  }

  /**
   * The actions of a crud's {@code @ViewToolbarButton} methods: what they ask before running and
   * what their button says meanwhile. They bubble to the crud, which only knows them as {@code
   * action-on-view-*}: advertised nowhere, the declared question was never asked.
   */
  public static List<Action> ofCrud(Class<?> crudClass, HttpRequest httpRequest) {
    return getAllMethods(crudClass).stream()
        .filter(method -> MetaAnnotations.isPresent(method, ViewToolbarButton.class))
        .filter(method -> io.mateu.core.domain.Authorizer.isVisible(method, httpRequest))
        .map(
            method ->
                FieldActionCollector.withBusyLabelOf(
                        method,
                        ToolbarButtons.toolbarAction(
                            PREFIX + method.getName(),
                            MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class),
                            MetaAnnotations.find(method, ViewToolbarButton.class)
                                .confirmationRequired(),
                            false))
                    .withBubble(true))
        .toList();
  }

  /**
   * The toolbar a record supplies ({@code ToolbarSupplier}): the buttons that name a method of the
   * record run as its {@code @Toolbar} ones do.
   */
  static List<UserTrigger> supplied(Object record, HttpRequest httpRequest) {
    var own = new HashSet<String>();
    for (var method : getAllMethods(record.getClass())) {
      if (isOwn(method, record)) {
        own.add(method.getName());
      }
    }
    return renamed(
        io.mateu.core.domain.out.componentmapper.ReflectionPageMapper.toolbarOf(
            record, httpRequest),
        id -> own.contains(id) ? PREFIX + id : id);
  }

  private static boolean isOwn(Method method, Object record) {
    return bubbles(method)
        && io.mateu.core.application.security.ActionMethods.isHandler(method, record.getClass());
  }

  /** The same buttons, each action under the id {@code rename} gives it. */
  public static List<UserTrigger> renamed(
      List<? extends UserTrigger> triggers, java.util.function.UnaryOperator<String> rename) {
    return triggers.stream().map(trigger -> renamed(trigger, rename)).toList();
  }

  private static UserTrigger renamed(
      UserTrigger trigger, java.util.function.UnaryOperator<String> rename) {
    if (trigger instanceof Button button) {
      return renamed(button, rename);
    }
    if (trigger instanceof ButtonGroup group) {
      return new ButtonGroup(
          group.id(),
          group.label(),
          group.iconOnLeft(),
          group.iconOnRight(),
          group.separatorBefore(),
          group.buttons() == null
              ? null
              : group.buttons().stream().map(button -> renamed(button, rename)).toList(),
          group.primary() == null ? null : renamed(group.primary(), rename),
          group.items() == null ? null : renamed(group.items(), rename),
          group.section(),
          group.visibleWhen(),
          group.enabledWhen(),
          group.disabledReason());
    }
    return trigger;
  }

  private static Button renamed(Button button, java.util.function.UnaryOperator<String> rename) {
    var id = button.resolvedActionId();
    return id == null ? button : button.toBuilder().actionId(rename.apply(id)).build();
  }

  /** The action id of the button for a record's {@code @Toolbar} method. */
  static String actionId(Method method) {
    return bubbles(method) ? PREFIX + method.getName() : method.getName();
  }

  static boolean bubbles(Method method) {
    return !MetaAnnotations.isPresent(method, RestAction.class)
        && !Publisher.class.isAssignableFrom(method.getReturnType());
  }

  /**
   * The actions behind those buttons, advertised by the record page: the record's own actions for
   * them (an {@code @Action}'s confirmation, validation…) under the bubbling id.
   *
   * @param record the object the page is being mapped from
   * @param recordActions the actions already collected for it
   */
  public static List<Action> bubbling(
      Object record, List<Action> recordActions, HttpRequest httpRequest) {
    if (record == null || httpRequest.getAttribute(RECORD_PAGE) != record) {
      return List.of();
    }
    var names = new HashSet<String>();
    for (var method : getAllMethods(record.getClass())) {
      var shown =
          MetaAnnotations.isPresent(method, Toolbar.class)
              || (httpRequest.getAttribute(WITH_BUTTONS) != null
                  && MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Button.class));
      if (shown && bubbles(method)) {
        names.add(method.getName());
      }
    }
    var actions = new java.util.ArrayList<Action>();
    recordActions.stream()
        .filter(action -> names.contains(action.id()))
        .map(action -> action.withId(PREFIX + action.id()).withBubble(true))
        .forEach(actions::add);
    if (record instanceof io.mateu.uidl.interfaces.ToolbarSupplier) {
      for (var method : getAllMethods(record.getClass())) {
        if (isOwn(method, record) && names.add(method.getName())) {
          actions.add(
              FieldActionCollector.withBusyLabelOf(
                      method,
                      ToolbarButtons.toolbarAction(
                          PREFIX + method.getName(),
                          MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class),
                          false,
                          false))
                  .withBubble(true));
        }
      }
    }
    if (httpRequest.getAttribute(CRUD_CLASS) instanceof Class<?> crudClass) {
      actions.addAll(ofCrud(crudClass, httpRequest));
    }
    return actions;
  }
}
