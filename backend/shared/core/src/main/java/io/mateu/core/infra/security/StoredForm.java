package io.mateu.core.infra.security;

import io.mateu.core.application.RoutedClassResolver;
import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder;
import io.mateu.core.infra.declarative.orchestrators.RoutedPage;
import io.mateu.core.infra.declarative.orchestrators.crud.CapabilityCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls;
import io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;

/**
 * The stored record behind a crud's edit page, for the buttons the page's own model declares. That
 * page is a view of its own, signed when it was drawn: a request cannot make up what it says, but
 * the record may have changed since. The page says which crud and which record it is of; a request
 * that does not say it, or names another, is still held to what the page was signed with.
 */
@Slf4j
public final class StoredForm {

  private StoredForm() {}

  /**
   * An action of {@code form} is enabled by the record it edits, as the store has it now. It is
   * refused when the caller has closed records in its list and may not open this one, or nothing
   * says which one it is.
   */
  public static void of(Object form, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (form == null || httpRequest == null || httpRequest.runActionRq() == null) {
      return;
    }
    var state = httpRequest.runActionRq().componentState();
    var crud = state == null ? null : listOf(state, command);
    judge(form.getClass(), command);
    if (crud == null
        || !form.getClass().equals(crud.editorClass())
        || !(state.get(RoutedPage.RECORD_KEY) instanceof String id)
        || state.containsKey(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER)) {
      return;
    }
    try {
      var named = String.valueOf(CrudIdExtractor.ofThePage(crud, id, httpRequest));
      PageScope.ofACrud(form, httpRequest);
      PageScope.ofRecord(form, () -> RecordCalls.edit(crud, named, httpRequest), httpRequest);
    } catch (MateuForbiddenException refused) {
      throw refused;
    } catch (RuntimeException notFound) {
      log.debug("no record behind the page: {}", notFound.toString());
    }
  }

  /**
   * The class a request names, before anything of it is created or read: to open it as to run
   * something on it.
   */
  public static void judgeNamed(RunActionCommand command) {
    var named = command.serverSideType();
    if (named == null || named.isBlank() || command.httpRequest() == null) {
      return;
    }
    Class<?> type;
    try {
      type = io.mateu.core.infra.reflection.ClassLoaders.forName(named);
    } catch (RuntimeException | LinkageError notAClass) {
      return; // whoever creates it says so
    }
    judge(type, command.actionId(), command);
  }

  /**
   * The request names a class that some list declares as a part of itself: one of those lists has
   * to open that record to the caller, or be open to them when the class is of its filters. The
   * server finds them by the class, whatever the request says of the list. When none has anything
   * closed to the caller, or the class is a page of its own, there is nothing to judge.
   */
  private static void judge(Class<?> form, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (httpRequest == null
        || httpRequest.runActionRq() == null
        || io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(form)
        || !YamlUidlLoader.isOfAClosedList(form, httpRequest)) {
      return;
    }
    var said = httpRequest.runActionRq().componentState();
    var state = said == null ? Map.<String, Object>of() : said;
    var page = listOf(state, command);
    for (var type : YamlUidlLoader.openListsOf(form, httpRequest)) {
      if (YamlUidlLoader.isOfTheFilters(type, form)
          && YamlUidlLoader.isListForTheCaller(type, httpRequest)) {
        return;
      }
      var known = page != null && page.metadataSource().equals(type);
      var list =
          CapabilityCrud.bridgeIfNeeded(
              MateuInstanceFactory.newInstance(type, Map.of(), httpRequest), state);
      if (list instanceof Crud<?, ?, ?, ?, ?, ?> crud
          && RecordCalls.pageOpens(crud, form, state, known, httpRequest)) {
        return;
      }
    }
    throw new MateuForbiddenException("no list opens this record to the caller: " + form.getName());
  }

  /** The same, of what the request came to when that is not what it names: its route says it. */
  public static void judgeOpened(Object instance, RunActionCommand command) {
    if (instance == null || instance.getClass().getName().equals(command.serverSideType())) {
      return;
    }
    judge(
        instance instanceof Crud<?, ?, ?, ?, ?, ?> crud
            ? crud.metadataSource()
            : instance.getClass(),
        command.actionId(),
        command);
  }

  private static void judge(Class<?> type, String action, RunActionCommand command) {
    ensureSomethingOpenLeadsTo(type, command);
    // the options of a field are the field's, not the record's
    if (action == null || !(action.startsWith("search-") || action.startsWith("codesearch-"))) {
      judge(type, command);
    }
  }

  /** Refuses what is only within lists that open none of it to the caller, a list too. */
  private static void ensureSomethingOpenLeadsTo(Class<?> type, RunActionCommand command) {
    if (YamlUidlLoader.isOnlyOfClosedLists(type, command.httpRequest())) {
      throw new MateuForbiddenException(
          "nothing open to the caller leads to it: " + type.getName());
    }
  }

  /** The list at the route the page says it is of, or null. */
  private static Crud<?, ?, ?, ?, ?, Object> listOf(
      Map<String, Object> state, RunActionCommand command) {
    if (!(state.get(RoutedPage.ROUTE_KEY) instanceof String route)) {
      return null;
    }
    Class<?> type = null;
    try {
      type =
          MateuBeanProvider.getSingletonBean(RoutedClassResolver.class)
              .resolveAnyAdapter(route, command)
              .map(io.mateu.core.application.ResolvedRoute::resolvedClass)
              .orElse(null);
    } catch (RuntimeException notResolved) {
      log.debug("no page at the page's own route: {}", notResolved.toString());
    }
    if (type == null) { // the adapters whose routes that one does not know
      type =
          YamlUidlLoader.servedAt(
              (command.baseUrl() == null ? "" : command.baseUrl()) + "/" + route,
              command.httpRequest());
    }
    return type == null || !Crud.class.isAssignableFrom(type)
        ? null
        : created(type, command.httpRequest());
  }

  @SuppressWarnings("unchecked")
  private static Crud<?, ?, ?, ?, ?, Object> created(Class<?> type, HttpRequest httpRequest) {
    return (Crud<?, ?, ?, ?, ?, Object>)
        MateuInstanceFactory.newInstance(type, Map.of(), httpRequest);
  }
}
