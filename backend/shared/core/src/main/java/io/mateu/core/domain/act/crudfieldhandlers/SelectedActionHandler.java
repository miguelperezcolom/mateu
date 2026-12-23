package io.mateu.core.domain.act.crudfieldhandlers;

import io.mateu.uidl.data.State;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;

public class SelectedActionHandler {

  public static Object handleSelected(
      Object crudOrchestrator,
      String actionId,
      HttpRequest httpRequest,
      String _state,
      Map<String, Object> _show_detail,
      Map<String, Object> _editing,
      Field field,
      String fieldId) {
    // only what it adds: the rest may have been edited while this was on its way
    var newState = new java.util.HashMap<String, Object>();
    var state = httpRequest.runActionRq().componentState();
    if (state.get(fieldId + "_selected_items") instanceof List<?> selected
        && !selected.isEmpty()
        && selected.get(0) instanceof Map<?, ?> values) {
      values.forEach((key, value) -> newState.put(fieldId + "-" + key, value));
      var items = (List<Map<String, Object>>) state.get(fieldId);
      var position = getIndex(items, values.get("_rowNumber"));
      newState.put(fieldId + "_position", (position + 1) + "/" + items.size());
    }
    return new State(newState);
  }

  public static int getIndex(List<Map<String, Object>> list, Object rowNumber) {
    return CrudFieldHandlerHelper.findPositionByRowNumber(list, rowNumber);
  }
}
