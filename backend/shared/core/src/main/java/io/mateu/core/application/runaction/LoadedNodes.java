package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.uidl.data.Load;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * The {@code load:} of a definition's components, as the model holds it: {@code {type: Card, load:
 * {…}}} is a {@code LoadedPart} around the card. A column and the parts that only fit in a list of
 * their own kind have a {@code load} of their own.
 */
@Slf4j
public final class LoadedNodes {

  static final String LOAD = "load";

  private static final ObjectMapper MAPPER = YamlUidlMapperFactory.create();

  /** Those whose record holds its {@code load}. */
  private static final Set<String> OWN =
      Set.of("GridColumn", "Tab", "AccordionPanel", "FoldoutPanel", "MetricCard", "LoadedPart");

  /** The lists (and slots) of one kind of component: a part around one does not fit there. */
  private static final Set<String> OF_ONE_KIND =
      Set.of("avatars", "badges", "buttons", "filters", "items", "kpis", "primary", "toolbar");

  private LoadedNodes() {}

  /** The {@code load:} as the loader reads it; null when a key of it has the wrong shape. */
  public static Load loadOf(JsonNode written) {
    if (!(written instanceof ObjectNode)) {
      return null;
    }
    var load = (ObjectNode) written.deepCopy();
    sized(load);
    try {
      return MAPPER.treeToValue(load, Load.class);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      return null;
    }
  }

  /** {@code tree} with its parts wrapped; the very same instance when nothing in it loads. */
  static JsonNode wrapped(JsonNode tree) {
    return mentionsALoad(tree) ? wrapped(tree.deepCopy(), true) : tree;
  }

  private static boolean mentionsALoad(JsonNode node) {
    if (node == null) {
      return false;
    }
    if (node.path(LOAD).isObject()) {
      return true;
    }
    for (var child : node) {
      if (mentionsALoad(child)) {
        return true;
      }
    }
    return false;
  }

  private static JsonNode wrapped(JsonNode node, boolean anyComponentFits) {
    if (node instanceof ArrayNode list) {
      for (int i = 0; i < list.size(); i++) {
        list.set(i, wrapped(list.get(i), anyComponentFits));
      }
      return list;
    }
    if (!(node instanceof ObjectNode object)) {
      return node;
    }
    var type = object.path("type").asText("");
    var names = new java.util.ArrayList<String>();
    object.fieldNames().forEachRemaining(names::add);
    for (var name : names) {
      if (!LOAD.equals(name)) {
        var ofOneKind =
            OF_ONE_KIND.contains(name) || ("BoardLayout".equals(type) && "rows".equals(name));
        object.set(name, wrapped(object.get(name), !ofOneKind));
      }
    }
    if (!(object.get(LOAD) instanceof ObjectNode load)) {
      return object;
    }
    sized(load);
    if (type.isEmpty() || OWN.contains(type)) {
      return object;
    }
    object.remove(LOAD);
    if (!anyComponentFits) {
      log.warn("The load of a {} in a list of its own kind is left out", type);
      return object;
    }
    var part = object.objectNode();
    part.put("type", "LoadedPart");
    if (object.hasNonNull("id")) {
      part.set("id", object.get("id"));
    }
    part.set("content", object);
    part.set(LOAD, load);
    return part;
  }

  /** {@code placeholder: {skeleton: 4}}: the kind and how many. */
  private static void sized(ObjectNode load) {
    if (load.get("placeholder") instanceof ObjectNode sized && sized.size() > 0) {
      var only = sized.fields().next();
      load.put("placeholder", only.getKey());
      if (only.getValue().canConvertToInt() && only.getValue().isIntegralNumber()) {
        load.set("placeholderCount", only.getValue());
      }
    }
  }
}
