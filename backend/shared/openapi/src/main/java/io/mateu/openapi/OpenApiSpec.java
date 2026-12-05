package io.mateu.openapi;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * An OpenAPI 3.x document with its LOCAL references resolved ({@code #/components/...}) and {@code
 * allOf} merged — what the generator reads. A reference to another document is not followed (it is
 * reported and read as an empty schema).
 */
final class OpenApiSpec {

  static final ObjectMapper YAML = new ObjectMapper(new YAMLFactory());

  final JsonNode root;
  final List<String> warnings;

  private OpenApiSpec(JsonNode root, List<String> warnings) {
    this.root = root;
    this.warnings = warnings;
  }

  /** Reads JSON or YAML (JSON is YAML). */
  static OpenApiSpec read(String text, List<String> warnings) {
    JsonNode root;
    try {
      root = YAML.readTree(text);
    } catch (Exception e) {
      throw new IllegalArgumentException(
          "The OpenAPI document could not be read: " + e.getMessage());
    }
    if (root == null || !root.isObject() || !root.has("paths")) {
      throw new IllegalArgumentException("That is not an OpenAPI document: it has no `paths`.");
    }
    var version = root.path("openapi").asText("");
    if (!version.startsWith("3.")) {
      throw new IllegalArgumentException(
          "Only OpenAPI 3.x is supported"
              + (root.has("swagger") ? " (this is Swagger 2.0: convert it first)" : "")
              + ".");
    }
    return new OpenApiSpec(root, warnings);
  }

  /** The node with its {@code $ref} followed (once, or until a cycle). */
  JsonNode deref(JsonNode node) {
    Set<String> seen = new HashSet<>();
    while (node != null && node.has("$ref")) {
      var ref = node.get("$ref").asText();
      if (!seen.add(ref)) return JsonNodeFactory.instance.objectNode();
      if (!ref.startsWith("#/")) {
        warnings.add("A reference to another document is not followed: " + ref);
        return JsonNodeFactory.instance.objectNode();
      }
      JsonNode target = root;
      for (var part : ref.substring(2).split("/")) {
        target = target.path(part.replace("~1", "/").replace("~0", "~"));
      }
      if (target.isMissingNode()) {
        warnings.add("A reference that points nowhere: " + ref);
        return JsonNodeFactory.instance.objectNode();
      }
      node = target;
    }
    return node;
  }

  /**
   * A schema ready to read: referenced, {@code allOf} merged (properties and required united),
   * {@code oneOf}/{@code anyOf} of one non-null schema unwrapped (3.1's nullable spelling).
   */
  JsonNode schema(JsonNode node) {
    return schema(node, 0);
  }

  private JsonNode schema(JsonNode node, int depth) {
    node = deref(node);
    if (node == null || !node.isObject() || depth > 12) {
      return JsonNodeFactory.instance.objectNode();
    }
    for (var key : List.of("oneOf", "anyOf")) {
      if (node.has(key) && node.get(key).isArray()) {
        var nonNull = new ArrayList<JsonNode>();
        for (var option : node.get(key)) {
          var o = deref(option);
          if (!"null".equals(o.path("type").asText())) nonNull.add(o);
        }
        if (nonNull.size() == 1) return schema(nonNull.get(0), depth + 1);
      }
    }
    if (!node.has("allOf")) return node;
    ObjectNode merged = ((ObjectNode) node).deepCopy();
    merged.remove("allOf");
    ObjectNode properties =
        merged.has("properties") && merged.get("properties").isObject()
            ? (ObjectNode) merged.get("properties")
            : merged.putObject("properties");
    Set<String> required = new LinkedHashSet<>();
    merged.path("required").forEach(r -> required.add(r.asText()));
    for (var part : node.get("allOf")) {
      var p = schema(part, depth + 1);
      p.path("properties").properties().forEach(e -> properties.set(e.getKey(), e.getValue()));
      p.path("required").forEach(r -> required.add(r.asText()));
      if (!merged.has("type") && p.has("type")) merged.set("type", p.get("type"));
    }
    if (!required.isEmpty()) {
      ArrayNode r = merged.putArray("required");
      required.forEach(r::add);
    }
    if (properties.isEmpty() && !node.path("properties").isObject()) merged.remove("properties");
    return merged;
  }

  /** The JSON type of a schema: its {@code type}, or the first non-null of a 3.1 type list. */
  static String typeOf(JsonNode schema) {
    var type = schema.path("type");
    if (type.isArray()) {
      for (var t : type) if (!"null".equals(t.asText())) return t.asText();
      return "";
    }
    if (type.isTextual()) return type.asText();
    if (schema.has("properties")) return "object";
    if (schema.has("items")) return "array";
    if (schema.has("enum")) return "string";
    return "";
  }

  /** The schema of an operation's success answer (200, 201, 2XX, default), in a JSON media type. */
  JsonNode successSchema(JsonNode operation) {
    var responses = operation.path("responses");
    for (var code : List.of("200", "201", "2XX", "2xx", "default")) {
      var response = deref(responses.path(code));
      var schema = jsonSchemaOf(response.path("content"));
      if (schema != null) return schema(schema);
    }
    return null;
  }

  /** The schema of an operation's JSON request body, if it has one. */
  JsonNode requestSchema(JsonNode operation) {
    var body = deref(operation.path("requestBody"));
    var schema = jsonSchemaOf(body.path("content"));
    return schema == null ? null : schema(schema);
  }

  /** Whether the operation's body is something other than JSON (a file upload, a form). */
  boolean hasNonJsonBody(JsonNode operation) {
    var content = deref(operation.path("requestBody")).path("content");
    return content.isObject() && !content.isEmpty() && jsonSchemaOf(content) == null;
  }

  private static JsonNode jsonSchemaOf(JsonNode content) {
    if (!content.isObject()) return null;
    JsonNode any = null;
    for (var e : (Iterable<java.util.Map.Entry<String, JsonNode>>) content.properties()::iterator) {
      var type = e.getKey().toLowerCase();
      if (type.contains("json")) return e.getValue().path("schema");
      if (type.equals("*/*")) any = e.getValue().path("schema");
    }
    return any;
  }

  /** The parameters of an operation: the path item's and its own (the operation's win). */
  List<JsonNode> parameters(JsonNode pathItem, JsonNode operation) {
    var out = new ArrayList<JsonNode>();
    var names = new HashSet<String>();
    for (var p : operation.path("parameters")) {
      var param = deref(p);
      names.add(param.path("in").asText() + ":" + param.path("name").asText());
      out.add(param);
    }
    for (var p : pathItem.path("parameters")) {
      var param = deref(p);
      if (names.add(param.path("in").asText() + ":" + param.path("name").asText())) out.add(param);
    }
    return out;
  }
}
