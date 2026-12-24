package io.mateu.core.infra.security;

import io.mateu.core.application.RoutedClassResolver;
import io.mateu.core.application.runaction.RunActionCommand;
import io.mateu.core.domain.out.componentmapper.EmbeddedOrchestratorFieldBuilder;
import io.mateu.core.infra.declarative.orchestrators.RoutedPage;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.di.MateuBeanProvider;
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

  /** An action of {@code form} is enabled by the record it edits, as the store has it now. */
  public static void of(Object form, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (form == null || httpRequest == null || httpRequest.runActionRq() == null) {
      return;
    }
    var state = httpRequest.runActionRq().componentState();
    if (state == null
        || !(state.get(RoutedPage.RECORD_KEY) instanceof String id)
        || !(state.get(RoutedPage.ROUTE_KEY) instanceof String route)) {
      return;
    }
    try {
      var type =
          MateuBeanProvider.getSingletonBean(RoutedClassResolver.class)
              .resolve(route, command)
              .map(io.mateu.core.application.ResolvedRoute::resolvedClass)
              .orElse(null);
      if (type == null || !Crud.class.isAssignableFrom(type)) {
        return;
      }
      @SuppressWarnings("unchecked")
      var crud =
          (Crud<?, ?, ?, ?, ?, Object>)
              MateuInstanceFactory.newInstance(type, Map.of(), httpRequest);
      if (form.getClass().equals(crud.editorClass())) {
        var named =
            String.valueOf(
                io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor
                    .ofThePage(crud, id, httpRequest));
        io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.judge(
            crud, named, httpRequest);
        if (state.containsKey(EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER)) {
          return;
        }
        PageScope.ofACrud(form, httpRequest);
        PageScope.ofRecord(
            form,
            () ->
                io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.edit(
                    crud, named, httpRequest),
            httpRequest);
      }
    } catch (io.mateu.core.application.security.MateuForbiddenException refused) {
      throw refused;
    } catch (RuntimeException notFound) {
      log.debug("no crud at the page's own route: {}", notFound.toString());
    }
  }
}
