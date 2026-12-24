package io.mateu.core.infra.declarative.orchestrators.crud.routeresolvers;

import io.mateu.core.infra.declarative.orchestrators.MultiView;
import io.mateu.core.infra.declarative.orchestrators.OrchestrationResult;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.uidl.interfaces.HttpRequest;

public class EditRouteResolver implements CrudOrchestratorRouteResolver {
  @Override
  public boolean supports(String route, HttpRequest httpRequest, MultiView orchestrator) {
    return route.endsWith("/edit")
        && (!(orchestrator instanceof Crud<?, ?, ?, ?, ?, ?> crud) || crud.canEdit());
  }

  @Override
  public OrchestrationResult resolve(String route, HttpRequest httpRequest, Crud orchestrator) {
    route = route.substring(0, route.lastIndexOf("/edit"));
    var id = route.substring(httpRequest.runActionRq().consumedRoute().length() + 1);
    io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers.CrudIdExtractor.judge(
        orchestrator, id, httpRequest);
    io.mateu.core.infra.observability.RequestObservation.recordSegment(httpRequest, id);
    httpRequest.setAttribute(
        io.mateu.core.infra.declarative.orchestrators.RoutedPage.RECORD_ATTRIBUTE, id);
    var editor =
        io.mateu.core.infra.security.PageScope.found(
            () -> orchestrator.edit(orchestrator.toId(id), httpRequest), httpRequest);
    httpRequest.setAttribute("selectedItem", editor);
    return new OrchestrationResult(
        "edit", editor, CrudFormComponentBuilder.build(false, httpRequest, editor, orchestrator));
  }
}
