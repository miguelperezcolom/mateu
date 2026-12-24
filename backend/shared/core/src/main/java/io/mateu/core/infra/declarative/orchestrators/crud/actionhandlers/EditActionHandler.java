package io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers;

import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.infra.declarative.orchestrators.crud.CrudActionResult;
import io.mateu.uidl.interfaces.HttpRequest;

public class EditActionHandler implements CrudOrchestratorActionHandler {
  @Override
  public boolean supports(String actionId, HttpRequest httpRequest) {
    return "edit".equals(actionId);
  }

  @Override
  public Object handleAction(String actionId, HttpRequest httpRequest, Crud orchestrator) {
    io.mateu.core.infra.declarative.orchestrators.crud.CrudWriteGate.checkEdit(orchestrator);
    var id = CrudIdExtractor.extractId(orchestrator, httpRequest);
    if (orchestrator.editInDrawer()) {
      Object editor;
      try {
        editor =
            io.mateu.core.infra.security.PageScope.found(
                () ->
                    io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.editForm(
                        orchestrator, id, httpRequest),
                httpRequest);
      } catch (java.util.NoSuchElementException gone) {
        throw new io.mateu.uidl.UserFacingException(
            "This record no longer exists. Reload the list to see the current records.");
      }
      httpRequest.setAttribute("selectedItem", editor);
      return CrudDrawerBuilder.build(
          false, orchestrator.editLabel(), editor, orchestrator, httpRequest);
    }
    io.mateu.core.infra.declarative.orchestrators.crud.RecordCalls.judge(
        orchestrator, id, true, httpRequest);
    return CrudActionResult.of(actionId).withSavedId(id).withRoute("/" + id + "/edit");
  }
}
