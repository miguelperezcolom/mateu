package io.mateu.apptemplates.common.backend.rest;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.Json;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.common.contract.ResourceSpec;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The template's own backend served over HTTP with binding v1 (design/app-templates.md §4.3), under
 * {@code app.backend.base-path} (default {@code /api}). It is what the YAML twin reads, what {@code
 * ContractVerifier} is held to in the template's tests, and what a Java template in HTTP mode can
 * point at. Only on when the template runs on its in-memory backend (no {@code app.backend.url}).
 *
 * <p>JSON is written with the binding's own mapper ({@link Json}), never the framework's, so the
 * wire does not depend on the hosting framework's Jackson configuration.
 */
@RestController
@RequestMapping(
    path = "${app.backend.base-path:/api}",
    produces = MediaType.APPLICATION_JSON_VALUE)
@ConditionalOnExpression("'${app.backend.url:}'.isBlank()")
public class ContractRestController {

  private static final List<String> RESERVED = List.of("q", "page", "size", "sort");

  private final Backend backend;

  public ContractRestController(Backend backend) {
    this.backend = backend;
  }

  @GetMapping("/views/{view}")
  public ResponseEntity<String> view(
      @PathVariable String view, @RequestParam Map<String, String> params) {
    var spec = backend.contract().view(view).orElseThrow(() -> BackendException.notFound("View " + view));
    return ok(backend.view(spec.name(), params, Object.class));
  }

  @GetMapping("/{resource}")
  public ResponseEntity<String> list(
      @PathVariable String resource, @RequestParam Map<String, String> params) {
    var spec = spec(resource, "list");
    var filters = new LinkedHashMap<String, String>();
    var required = new LinkedHashMap<String, String>();
    params.forEach(
        (k, v) -> {
          if (spec.params().containsKey(k)) {
            required.put(k, v);
          } else if (!RESERVED.contains(k)) {
            filters.put(k, v);
          }
        });
    checkParams(spec, required);
    String sort = null;
    var descending = false;
    if (params.get("sort") != null && !params.get("sort").isBlank()) {
      var parts = params.get("sort").split(",");
      sort = parts[0];
      descending = parts.length > 1 && parts[1].equalsIgnoreCase("desc");
    }
    var page = backend.port(resource)
        .list(
            new Query(
                params.get("q"),
                intOr(params.get("page"), 0),
                intOr(params.get("size"), Query.DEFAULT_SIZE),
                sort,
                descending,
                filters,
                required));
    return ok(page);
  }

  @GetMapping("/{resource}/{key}")
  public ResponseEntity<String> get(
      @PathVariable String resource, @PathVariable String key, @RequestParam Map<String, String> params) {
    var spec = spec(resource, "get");
    checkParams(spec, params);
    return ok(
        backend.port(resource)
            .get(key, params)
            .orElseThrow(() -> BackendException.notFound(title(spec) + " " + key)));
  }

  @PostMapping(path = "/{resource}", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<String> create(@PathVariable String resource, @RequestBody String body) {
    spec(resource, "create");
    return ResponseEntity.status(201)
        .contentType(MediaType.APPLICATION_JSON)
        .body(Json.write(createIn(backend.port(resource), body)));
  }

  @PutMapping(path = "/{resource}/{key}", consumes = MediaType.APPLICATION_JSON_VALUE)
  public ResponseEntity<String> update(
      @PathVariable String resource,
      @PathVariable String key,
      @RequestParam Map<String, String> params,
      @RequestBody String body) {
    var spec = spec(resource, "update");
    checkParams(spec, params);
    return ok(updateIn(backend.port(resource), key, body, params));
  }

  @DeleteMapping("/{resource}/{key}")
  public ResponseEntity<Void> delete(@PathVariable String resource, @PathVariable String key) {
    spec(resource, "delete");
    backend.port(resource).delete(key);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{resource}/{key}/actions/{action}")
  public ResponseEntity<String> act(
      @PathVariable String resource,
      @PathVariable String key,
      @PathVariable String action,
      @RequestParam Map<String, String> params,
      @RequestBody(required = false) String body) {
    var spec = spec(resource, null);
    checkParams(spec, params);
    var input = inputOf(body);
    var result = backend.port(resource).act(key, action, input, params);
    var answer = new LinkedHashMap<String, Object>();
    answer.put("message", result.message());
    answer.put("item", result.item());
    return ok(answer);
  }

  @PostMapping("/{resource}/actions/{action}")
  public ResponseEntity<String> actOnMany(
      @PathVariable String resource,
      @PathVariable String action,
      @RequestBody(required = false) String body) {
    spec(resource, null);
    var tree = treeOf(body);
    var input = inputOf(body);
    var port = backend.port(resource);
    if (tree != null && tree.has("ids")) {
      var ids = new ArrayList<String>();
      tree.path("ids").forEach(id -> ids.add(id.asText()));
      return ok(port.actOnSelection(ids, action, input));
    }
    var result = port.actOnCollection(action, input);
    var answer = new LinkedHashMap<String, Object>();
    answer.put("message", result.message());
    answer.put("item", result.item());
    return ok(answer);
  }

  @GetMapping("/{resource}/{key}/{child}")
  public ResponseEntity<String> children(
      @PathVariable String resource,
      @PathVariable String key,
      @PathVariable String child,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    var spec = spec(resource, "get");
    spec.child(child).orElseThrow(() -> BackendException.notFound(resource + "/" + child));
    return ok(backend.port(resource).children(key, child, Object.class, page, size));
  }

  @ExceptionHandler(BackendException.class)
  public ResponseEntity<String> refused(BackendException e) {
    return ResponseEntity.status(e.status())
        .contentType(MediaType.APPLICATION_JSON)
        .body(Json.write(Map.of("message", e.getMessage())));
  }

  @ExceptionHandler(IllegalArgumentException.class)
  public ResponseEntity<String> badRequest(IllegalArgumentException e) {
    return refused(BackendException.badRequest(e.getMessage()));
  }

  // ── helpers ──────────────────────────────────────────────────────────────────────────────

  private ResourceSpec spec(String resource, String operation) {
    var spec =
        backend.contract().resource(resource)
            .orElseThrow(() -> BackendException.notFound("Resource " + resource));
    if (operation != null && !spec.offers(operation)) {
      throw new BackendException(405, title(spec) + " cannot be " + pastTense(operation));
    }
    return spec;
  }

  private static void checkParams(ResourceSpec spec, Map<String, String> params) {
    spec.params().forEach(
        (name, field) -> {
          if (field.required() && (params.get(name) == null || params.get(name).isBlank())) {
            throw BackendException.badRequest(title(spec) + " needs the parameter " + name);
          }
        });
  }

  private static <T> T createIn(ResourcePort<T> port, String body) {
    return port.create(Json.read(body, port.type()));
  }

  private static <T> T updateIn(ResourcePort<T> port, String key, String body, Map<String, String> params) {
    return port.update(key, Json.read(body, port.type()), params);
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> inputOf(String body) {
    var tree = treeOf(body);
    if (tree == null || !tree.has("input") || tree.get("input").isNull()) {
      return Map.of();
    }
    return Json.convert(tree.get("input"), Map.class);
  }

  private static JsonNode treeOf(String body) {
    if (body == null || body.isBlank()) {
      return null;
    }
    try {
      return Json.MAPPER.readTree(body);
    } catch (Exception e) {
      throw BackendException.badRequest("The body is not JSON");
    }
  }

  private static ResponseEntity<String> ok(Object value) {
    return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(Json.write(value));
  }

  private static int intOr(String text, int fallback) {
    try {
      return text == null || text.isBlank() ? fallback : Integer.parseInt(text);
    } catch (NumberFormatException e) {
      return fallback;
    }
  }

  private static String title(ResourceSpec spec) {
    return spec.title() != null ? spec.title() : spec.name();
  }

  private static String pastTense(String operation) {
    return switch (operation) {
      case "list" -> "listed";
      case "get" -> "read one by one";
      case "create" -> "created";
      case "update" -> "changed";
      case "delete" -> "deleted";
      default -> operation;
    };
  }
}
