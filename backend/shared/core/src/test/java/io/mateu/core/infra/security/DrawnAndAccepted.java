package io.mateu.core.infra.security;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.core.application.security.WireTypes;
import io.mateu.core.infra.declarative.orchestrators.wizard.Wizard;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.core.infra.reflection.read.AllFieldsProvider;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Disabled;
import io.mateu.uidl.annotations.DisabledUnless;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/**
 * Every page any test draws, against {@code EditableNow}: a field that goes out with no input is
 * locked, and one that goes out with an input is not. So the next way to draw one without it is
 * caught by whoever draws it first.
 */
public final class DrawnAndAccepted {

  private DrawnAndAccepted() {}

  /** {@code increment}, once it is seen to agree. */
  public static UIIncrementDto look(UIIncrementDto increment, HttpRequest httpRequest) {
    var fields = new ArrayList<Map.Entry<String, JsonNode>>();
    if (increment == null || increment.fragments() == null) {
      return increment;
    }
    try {
      // what is on screen: an offline pack brings the view and the edit form of a record in its
      // data
      for (var fragment : increment.fragments()) {
        if (fragment != null && fragment.component() != null) {
          JsonNode screen =
              io.mateu.core.infra.WireMapper.shared().valueToTree(fragment.component());
          drawn(screen, "", fields);
        }
      }
    } catch (IllegalArgumentException noWireValue) {
      return increment; // a test of what is not to be written
    }
    var wrong = new TreeSet<String>();
    for (var drawn : fields) {
      var type = drawn.getKey().isEmpty() ? null : WireTypes.loadWithoutInit(drawn.getKey());
      if (type == null || WireTypes.isFramework(type) || PageScope.decidesByCode(type)) {
        continue;
      }
      var field = drawn.getValue();
      var key = field.path("fieldId").asText();
      var locks = PageScope.declaredLocks(type, httpRequest);
      if (Wizard.class.isAssignableFrom(type) || !locks.containsKey(key)) {
        continue; // a wizard's fields are its steps', drawn under their own names
      }
      var given = PageScope.given(httpRequest).containsKey(key);
      var shown =
          field.path("readOnly").asBoolean()
              || field.path("propertyRow").asBoolean()
              || field.path("propertyCell").asBoolean()
              || List.of("plainText", "badge", "bulletedList")
                  .contains(field.path("stereotype").asText());
      if (shown == (locks.get(key) || given)) {
        continue;
      }
      if (shown
          && (!PageScope.isAPage(type, httpRequest)
              || io.mateu.core.infra.declarative.orchestrators.crud.actionhandlers
                  .ActionOnViewActionHandler.isOnARecordPage(httpRequest))
          && isAView(drawn.getKey(), fields)) {
        // a record's view edits nothing: its actions are told so (PageScope.ofRecord), and the
        // record drawn again by one of its own is that view
        continue;
      }
      // one disabled or hidden goes out as an input, with a rule that shuts it; what a page gives
      // its
      // list, or the caller may not see, is not theirs whatever is drawn
      var declared = declared(type, key);
      if (!shown
          && (given
              || PageScope.unseen(type, httpRequest).contains(key)
              || elsewhere(key, httpRequest)
              || (declared != null
                  && (MetaAnnotations.isPresent(declared, Disabled.class)
                      || MetaAnnotations.isPresent(declared, DisabledUnless.class)
                      || MetaAnnotations.isPresent(declared, Hidden.class))))) {
        continue;
      }
      wrong.add(type.getName() + "." + key + " is " + (shown ? "not " : "") + "locked");
    }
    if (!wrong.isEmpty()) {
      for (var f : fields)
        System.err.println(
            "DBG "
                + f.getKey()
                + " "
                + f.getValue().path("fieldId")
                + " ro="
                + f.getValue().path("readOnly")
                + " "
                + f.getValue().path("stereotype")
                + " page="
                + PageScope.isAPage(WireTypes.loadWithoutInit(f.getKey()), httpRequest));
      throw new AssertionError(
          "what is drawn and what is accepted differ (EditableNow): " + String.join(", ", wrong));
    }
    return increment;
  }

  private static boolean isAView(String type, List<Map.Entry<String, JsonNode>> fields) {
    return fields.stream()
        .filter(f -> f.getKey().equals(type))
        // an object the record has, with no section of its own, goes out as an input in its view
        // too
        .filter(f -> !holdsAnObject(type, f.getValue().path("fieldId").asText()))
        .allMatch(
            f ->
                f.getValue().path("readOnly").asBoolean()
                    || f.getValue().path("propertyRow").asBoolean()
                    || f.getValue().path("propertyCell").asBoolean()
                    || f.getValue().path("stereotype").asText().equals("grid"));
  }

  private static boolean holdsAnObject(String type, String key) {
    var owner = WireTypes.loadWithoutInit(type);
    var field = owner == null ? null : declared(owner, key.split("-", 2)[0]);
    return field != null && io.mateu.core.domain.FieldAccess.isApplicationType(field.getType());
  }

  private static boolean elsewhere(String key, HttpRequest httpRequest) {
    return httpRequest.getAttribute(PageScope.LOCKED_ELSEWHERE)
            instanceof java.util.Collection<?> names
        && names.contains(key.split("-", 2)[0]);
  }

  private static Field declared(Class<?> type, String key) {
    Field found = null;
    for (var step : key.split("-")) {
      var at = type;
      found =
          AllFieldsProvider.getAllFields(at).stream()
              .filter(f -> f.getName().equals(step))
              .findFirst()
              .orElse(null);
      if (found == null) {
        return null;
      }
      type = found.getType();
    }
    return found;
  }

  private static void drawn(JsonNode node, String type, List<Map.Entry<String, JsonNode>> fields) {
    if (node.isObject()) {
      if ("ServerSide".equals(node.path("type").asText())) {
        type = node.path("serverSideType").asText("");
      }
      if ("FormField".equals(node.path("type").asText()) && node.path("fieldId").isTextual()) {
        fields.add(Map.entry(type, node));
      }
    }
    for (var child : node) {
      drawn(child, type, fields);
    }
  }
}
