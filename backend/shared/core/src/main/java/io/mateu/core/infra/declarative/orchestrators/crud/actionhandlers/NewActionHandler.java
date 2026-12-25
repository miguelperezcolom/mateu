package io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers;

import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudActionResult;
import io.mateu.uidl.interfaces.HttpRequest;

public class NewActionHandler implements CrudOrchestratorActionHandler {
  @Override
  public boolean supports(String actionId, HttpRequest httpRequest) {
    return "new".equals(actionId);
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest, Crud orchestrator) {
    io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate.checkCreate(orchestrator);
    io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.judgeCreate(
        orchestrator, httpRequest);
    if (orchestrator.editInDrawer()) {
      var creationForm =
          io.mateu.core.infra.security.PageScope.notStored(
              orchestrator.creationForm(httpRequest), httpRequest);
      return CrudDrawerBuilder.build(
          true, orchestrator.newLabel(), creationForm, orchestrator, httpRequest);
    }
    return CrudActionResult.of(actionId).withRoute("/new");
  }
}
