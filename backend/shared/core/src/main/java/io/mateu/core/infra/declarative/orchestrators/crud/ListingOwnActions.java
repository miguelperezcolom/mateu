package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.domain.out.componentmapper.RecordToolbar;
import io.mateu.core.domain.out.componentmapper.ReflectionPageMapper;
import io.mateu.core.domain.out.fragmentmapper.mappers.FieldActionCollector;
import io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers.RecordToolbarActions;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.data.UICommandType;
import io.mateu.uidl.fluent.Action;
import io.mateu.uidl.fluent.ToolbarButtons;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.ToolbarSupplier;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * What the class of a crud, or of a listing with capabilities, declares as any other page does: its
 * {@code @Toolbar} methods (or {@link ToolbarSupplier}) and its {@code @Action} methods. Its bulk
 * buttons ({@code @ListToolbarButton}) have a way of their own.
 */
@Slf4j
@io.mateu.uidl.annotations.Internal
public final class ListingOwnActions {

  /** The id the crud runs a method of its class by. */
  static final String PREFIX = "action-on-row-";

  private ListingOwnActions() {}

  /** Whether some method of the class is called {@code actionId}; the runner says if it may run. */
  static boolean names(Object behaviour, String actionId) {
    return actionId != null
        && getAllMethods(behaviour.getClass()).stream()
            .anyMatch(
                method ->
                    method.getName().equals(actionId)
                        && io.mateu.core.application.security.ActionMethods.isHandler(
                            method, behaviour.getClass()));
  }

  /** The classes already told what their list does not draw. */
  private static final Set<Class<?>> TOLD = ConcurrentHashMap.newKeySet();

  /** Said once per class: what a page draws and a list with records does not. */
  private static void warnOfWhatIsNotDrawn(Class<?> type) {
    if (!TOLD.add(type)) {
      return;
    }
    for (var method : getAllMethods(type)) {
      if (MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Button.class)
          && !MetaAnnotations.isPresent(method, Toolbar.class)
          && !isPlaced(method)) {
        log.warn(
            "{}.{} is a @Button and a listing with capabilities draws none: use @Toolbar, or"
                + " @ListToolbarButton when it works on the selected rows",
            type.getName(),
            method.getName());
      }
    }
    for (var field : getAllFields(type)) {
      if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.BadgeInHeader.class)) {
        log.warn(
            "{}.{} is a @BadgeInHeader and a listing with capabilities draws none: use @KPI, or"
                + " implement SubtitleSupplier",
            type.getName(),
            field.getName());
      }
    }
  }

  static List<UserTrigger> toolbar(Object behaviour, HttpRequest httpRequest) {
    warnOfWhatIsNotDrawn(behaviour.getClass());
    if (behaviour instanceof ToolbarSupplier) {
      return RecordToolbarActions.renamed(
          ReflectionPageMapper.toolbarOf(behaviour, httpRequest),
          id -> names(behaviour, id) ? PREFIX + id : id);
    }
    return RecordToolbar.of(
        List.of(
            new RecordToolbar.Source(
                behaviour,
                Toolbar.class,
                method -> PREFIX + method.getName(),
                ListingOwnActions::isPlainToolbar)),
        httpRequest);
  }

  /** The actions behind them, sent to the crud from its list. */
  static List<Action> actions(Object behaviour) {
    var actions = new ArrayList<Action>();
    for (var method : getAllMethods(behaviour.getClass())) {
      var declared = MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class);
      if (isPlainToolbar(method)) {
        actions.add(action(PREFIX + method.getName(), method, declared));
      } else if (declared != null && !isPlaced(method)) {
        actions.add(action(method.getName(), method, declared));
      }
    }
    return actions;
  }

  private static Action action(
      String id, Method method, io.mateu.uidl.annotations.Action declared) {
    return FieldActionCollector.withBusyLabelOf(
            method, ToolbarButtons.toolbarAction(id, declared, false, false))
        .withBubble(true);
  }

  /** Whether the button works on the checked rows: without the boxes it could never be pressed. */
  static boolean needsRows(Method method) {
    var toolbar = MetaAnnotations.find(method, Toolbar.class);
    return toolbar != null
        && isPlainToolbar(method)
        && (toolbar.selection() == ActionSelection.ONE
            || toolbar.selection() == ActionSelection.MANY);
  }

  /** {@code @Toolbar} beside a placement annotation only says how that button looks. */
  private static boolean isPlainToolbar(Method method) {
    return MetaAnnotations.isPresent(method, Toolbar.class) && !isPlaced(method);
  }

  private static boolean isPlaced(Method method) {
    return MetaAnnotations.isPresent(method, ListToolbarButton.class)
        || MetaAnnotations.isPresent(method, ViewToolbarButton.class);
  }

  /**
   * {@code UICommand.runAction("search")} answered by one of its actions means the listing's
   * search. It ran on the component that sent the action, which is the page around the listing: it
   * has no search, and the rows stayed as they were.
   */
  public static Object searchingTheListing(Object answer) {
    if (isSearch(answer)) {
      return UICommand.dispatchEvent(Crud.LISTING_CHANGED_EVENT);
    }
    if (answer instanceof Collection<?> many
        && many.stream().anyMatch(ListingOwnActions::isSearch)) {
      var answers = new ArrayList<Object>();
      many.forEach(one -> answers.add(searchingTheListing(one)));
      return answers;
    }
    return answer;
  }

  private static boolean isSearch(Object answer) {
    return answer instanceof UICommand command
        && command.type() == UICommandType.RunAction
        && command.data() instanceof Map<?, ?> data
        && "search".equals(data.get("actionId"))
        && data.get("targetComponentId") == null;
  }
}
