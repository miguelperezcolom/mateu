package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The field errors a failed REST call's body names — so an API's validation answer marks the form's
 * fields instead of becoming one toast. Reads, in this order, the first that yields any: {@code
 * errors}, {@code invalid-params}, {@code invalidParams}, {@code fieldErrors}, {@code violations}
 * and a {@code detail} LIST — RFC 7807/9457 and its common dialects (ASP.NET, Spring, Zalando,
 * FastAPI). Pinned by {@code conformance/client/service-errors.json}, which every leg runs: the
 * proxied one here (and the .NET/Python ports), the direct one in each client.
 */
public final class ServiceFieldErrors {

  static final int MAX_FIELDS = 50;
  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final List<String> CONTAINERS =
      List.of("errors", "invalid-params", "invalidParams", "fieldErrors", "violations", "detail");
  private static final List<String> FIELD_KEYS =
      List.of("field", "name", "property", "propertyPath", "param", "pointer", "path", "loc");
  private static final List<String> MESSAGE_KEYS =
      List.of("message", "reason", "detail", "msg", "defaultMessage", "title");
  private static final Set<String> LOC_ROOTS = Set.of("body", "query", "path", "header", "cookie");

  private ServiceFieldErrors() {}

  /** Field → its first message, or null when the body names none. */
  public static Map<String, String> of(String body) {
    if (body == null) return null;
    var text = body.trim();
    if (!text.startsWith("{")) return null;
    JsonNode json;
    try {
      json = MAPPER.readTree(text);
    } catch (Exception e) {
      return null;
    }
    if (json == null || !json.isObject()) return null;
    for (var key : CONTAINERS) {
      var value = json.get(key);
      if (value == null) continue;
      if ("detail".equals(key) && !value.isArray()) continue;
      var out = read(value);
      if (!out.isEmpty()) return out;
    }
    return null;
  }

  private static Map<String, String> read(JsonNode value) {
    var out = new LinkedHashMap<String, String>();
    if (value.isArray()) {
      for (var entry : value) {
        if (out.size() >= MAX_FIELDS) break;
        if (!entry.isObject()) continue;
        String field = null;
        for (var k : FIELD_KEYS) {
          field = fieldName(entry.get(k), "loc".equals(k));
          if (field != null) break;
        }
        String message = null;
        for (var k : MESSAGE_KEYS) {
          var m = entry.get(k);
          if (m != null && m.isTextual()) message = clipped(m.asText());
          if (message != null) break;
        }
        if (field != null && message != null) out.putIfAbsent(field, message);
      }
    } else if (value.isObject()) {
      for (var e : (Iterable<Map.Entry<String, JsonNode>>) value.properties()::iterator) {
        if (out.size() >= MAX_FIELDS) break;
        var field = normalized(e.getKey());
        if (field == null) continue;
        String message = null;
        if (e.getValue().isTextual()) message = clipped(e.getValue().asText());
        else if (e.getValue().isArray()) {
          for (var m : e.getValue()) {
            if (m.isTextual()) message = clipped(m.asText());
            if (message != null) break;
          }
        }
        if (message != null) out.putIfAbsent(field, message);
      }
    }
    return out;
  }

  private static String fieldName(JsonNode node, boolean loc) {
    if (node == null) return null;
    if (loc && node.isArray()) {
      var parts = new ArrayList<String>();
      for (var p : node) parts.add(p.asText());
      if (!parts.isEmpty() && LOC_ROOTS.contains(parts.get(0))) parts.remove(0);
      return parts.isEmpty() ? null : String.join(".", parts);
    }
    return node.isTextual() ? normalized(node.asText()) : null;
  }

  /** {@code #/a/b}, {@code /a/b} → {@code a.b}; {@code $.a} → {@code a}; blank → null. */
  static String normalized(String raw) {
    var s = raw.trim();
    if (s.startsWith("#")) s = s.substring(1);
    if (s.startsWith("/")) s = String.join(".", s.substring(1).split("/"));
    else if (s.startsWith("$.")) s = s.substring(2);
    else if (s.equals("$")) s = "";
    return s.isBlank() ? null : s;
  }

  private static String clipped(String text) {
    var clean = text.replaceAll("[\\p{Cntrl}&&[^\\n]]", "").replaceAll("\\s+", " ").trim();
    if (clean.isEmpty()) return null;
    return clean.length() > 300 ? clean.substring(0, 299) + "…" : clean;
  }
}
