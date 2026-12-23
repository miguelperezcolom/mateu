package io.mateu.core.domain.act.crudfieldhandlers;

import static io.mateu.core.infra.JsonSerializer.fromJson;
import static io.mateu.core.infra.JsonSerializer.toJson;
import static io.mateu.core.infra.declarative.orchestrators.wizard.Wizard.addRowNumber;
import static io.mateu.uidl.reflection.GenericClassProvider.getGenericClass;

import io.mateu.uidl.data.State;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.MateuInstanceFactory;
import java.lang.reflect.Field;
import java.util.*;

public class CreateActionHandler {

  public static Object handleCreate(
      Object crudOrchestrator,
      String actionId,
      HttpRequest httpRequest,
      String _state,
      Map<String, Object> _show_detail,
      Map<String, Object> _editing,
      Field field,
      String fieldId) {
    _show_detail.put(fieldId, actionId.endsWith("and-stay"));
    _editing.put(fieldId, !actionId.endsWith("and-stay"));

    // _rowClass only rides in the state for wizard steps; plain forms resolve the row type
    // from the field's generic type.
    var rowClass = CrudFieldHandlerHelper.rowClass(field, fieldId, httpRequest);

    Map<String, Object> filteredState =
        (Map<String, Object>) httpRequest.runActionRq().parameters().get("initiatorState");
    // what is typed inside an object of the row goes by the name of its input (address-city)
    var item =
        MateuInstanceFactory.newInstance(
            rowClass,
            io.mateu.core.infra.declarative.orchestrators.crud.ClientWritableFields.withItsInputs(
                rowClass, filteredState, httpRequest),
            null);

    var list = (List<Map<String, Object>>) httpRequest.runActionRq().componentState().get(fieldId);
    if (list == null) {
      list = List.of(fromJson(toJson(item)));
    } else {
      list = new ArrayList<>(list);
      list.add(fromJson(toJson(item)));
    }
    list.forEach(
        map -> {
          if (!map.containsKey("_rowNumber")) {
            map.put("_rowNumber", UUID.randomUUID().toString());
          }
        });
    var newState = CrudFieldHandlerHelper.newStateMap(httpRequest, _show_detail, _editing);
    newState.put(fieldId, list);
    addRowNumber(getGenericClass(field, List.class, "E"), newState);

    if (actionId.endsWith("_create-and-stay")) {
      var newItem = MateuInstanceFactory.newInstance(rowClass, Map.of(), httpRequest);
      return List.of(
          new State(newState),
          CrudFieldHandlerHelper.newRowEditor(field, fieldId, httpRequest, newItem));
    }

    return new State(newState);
  }
}
