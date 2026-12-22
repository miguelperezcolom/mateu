package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Holds a backend to an app template's contract over binding v1 (design/app-templates.md §4.5) —
 * verification, not generation: it does not matter whether the backend is the template's sample,
 * a Modux-generated service or your own, in Java or not.
 *
 * <p>Read checks (always, and safe on a live backend): every list answers {@code {items, total}}
 * with the contract's fields, every get answers its record, every child list and every view
 * answers its shape, and every selection action accepts an empty selection. Write checks (only with
 * {@code --writes}, never against production): create → get → update → delete round trips with
 * values made up from the field types.
 *
 * <pre>
 * java -cp app-template-common.jar io.mateu.apptemplates.common.contract.ContractVerifier \
 *     --contract app-template.yaml --base-url https://my-backend.example.com/api [--writes] \
 *     [--param settings.scope=org:northwind] [--header "Authorization: Bearer …"]
 * </pre>
 */
public final class ContractVerifier {

  private final AppTemplateContract contract;
  private final String baseUrl;
  private final Map<String, String> headers;
  private final Map<String, String> params;
  private final HttpClient client =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private final ObjectMapper json = new ObjectMapper();
  private final List<String> problems = new ArrayList<>();
  private int checks;

  public ContractVerifier(
      AppTemplateContract contract, String baseUrl, Map<String, String> headers, Map<String, String> params) {
    this.contract = contract;
    this.baseUrl = baseUrl.replaceAll("/+$", "");
    this.headers = Map.copyOf(headers);
    this.params = Map.copyOf(params);
  }

  /** What the backend does not do as the contract says; empty = it passes. */
  public List<String> verify(boolean writes) {
    problems.clear();
    checks = 0;
    for (var resource : contract.resources()) {
      verifyReads(resource);
      if (writes) {
        verifyWrites(resource);
      }
    }
    for (var view : contract.views()) {
      verifyView(view);
    }
    return List.copyOf(problems);
  }

  public int checks() {
    return checks;
  }

  // ── reads ────────────────────────────────────────────────────────────────────────────────

  private void verifyReads(ResourceSpec resource) {
    var required = requiredParams(resource);
    if (required == null) {
      return;
    }
    JsonNode first = null;
    if (resource.offers("list")) {
      var answer = call("GET", "/" + resource.name() + query(merge(required, Map.of("page", "0", "size", "5"))), null);
      if (answer.ok(200, "list " + resource.name())) {
        var body = answer.body();
        if (body == null || !body.path("items").isArray() || !body.has("total")) {
          problem("list " + resource.name() + ": the answer is not {items: [...], total: n}");
        } else {
          for (var item : body.path("items")) {
            shape("list " + resource.name() + " item", item, resource.fields());
            if (first == null) {
              first = item;
            }
          }
          // free text, sort and an unknown filter must be accepted
          var probe = merge(required, Map.of("q", "zz-no-match", "sort", resource.key() + ",desc", "zz-unknown", "x"));
          var searched = call("GET", "/" + resource.name() + query(probe), null);
          if (searched.ok(200, "list " + resource.name() + " with q, sort and an unknown filter")) {
            if (searched.body() == null || !searched.body().path("items").isArray()) {
              problem("list " + resource.name() + " with q: the answer is not a list envelope");
            }
          }
        }
      }
    }
    if (first != null && resource.offers("get")) {
      var key = first.path(resource.key()).asText();
      var answer = call("GET", "/" + resource.name() + "/" + enc(key) + query(required), null);
      if (answer.ok(200, "get " + resource.name() + "/" + key)) {
        shape("get " + resource.name(), answer.body(), resource.fields());
      }
      var missing = call("GET", "/" + resource.name() + "/zz-no-such-key" + query(required), null);
      if (missing.status() != 404) {
        problem("get " + resource.name() + "/<missing>: expected 404, got " + missing.status());
      }
      checks++;
      for (var child : resource.children()) {
        var children = call("GET", "/" + resource.name() + "/" + enc(key) + "/" + child.name() + "?page=0&size=5", null);
        if (children.ok(200, "children " + resource.name() + "/" + key + "/" + child.name())) {
          if (children.body() == null || !children.body().path("items").isArray()) {
            problem("children " + child.name() + ": the answer is not {items: [...], total: n}");
          } else {
            for (var item : children.body().path("items")) {
              shape("child " + resource.name() + "/" + child.name(), item, child.fields());
            }
          }
        }
      }
    }
    for (var action : resource.actions()) {
      if (action.on("selection")) {
        var answer =
            call("POST", "/" + resource.name() + "/actions/" + action.name(), Map.of("ids", List.of(), "input", Map.of()));
        if (answer.ok(200, "selection action " + resource.name() + "." + action.name() + " (empty selection)")) {
          var body = answer.body();
          if (body == null || !body.path("succeeded").isArray() || !body.path("failed").isArray()) {
            problem("selection action " + action.name() + ": the answer is not {succeeded: [], failed: []}");
          }
        }
      }
    }
  }

  // ── writes ───────────────────────────────────────────────────────────────────────────────

  private void verifyWrites(ResourceSpec resource) {
    if (!resource.offers("create") || !resource.params().isEmpty()) {
      return;
    }
    var sample = sample(resource.fields());
    // a required reference points at an existing record: the first one the referenced resource lists
    for (var e : resource.fields().entrySet()) {
      var f = e.getValue();
      if ("ref".equals(f.type()) && f.required() && !f.readOnly() && f.ref() != null) {
        var first = call("GET", "/" + f.ref() + "?page=0&size=1", null);
        var target = contract.resource(f.ref());
        if (first.status() == 200 && first.body() != null && first.body().path("items").size() > 0 && target.isPresent()) {
          sample.put(e.getKey(), first.body().path("items").get(0).path(target.get().key()).asText());
        }
      }
    }
    var created = call("POST", "/" + resource.name(), sample);
    if (!created.ok(201, "create " + resource.name())) {
      return;
    }
    shape("create " + resource.name(), created.body(), resource.fields());
    var key = created.body() == null ? "" : created.body().path(resource.key()).asText("");
    if (key.isBlank()) {
      problem("create " + resource.name() + ": the answer carries no " + resource.key());
      return;
    }
    if (resource.offers("get")) {
      call("GET", "/" + resource.name() + "/" + enc(key), null).ok(200, "get the created " + resource.name());
    }
    if (resource.offers("update")) {
      var updated = call("PUT", "/" + resource.name() + "/" + enc(key), created.body());
      if (updated.ok(200, "update " + resource.name())) {
        shape("update " + resource.name(), updated.body(), resource.fields());
      }
    }
    if (resource.offers("delete")) {
      call("DELETE", "/" + resource.name() + "/" + enc(key), null).ok(204, "delete " + resource.name());
      var gone = call("GET", "/" + resource.name() + "/" + enc(key), null);
      if (resource.offers("get") && gone.status() != 404) {
        problem("get a deleted " + resource.name() + ": expected 404, got " + gone.status());
      }
    }
  }

  private void verifyView(ViewSpec view) {
    var p = new LinkedHashMap<String, String>();
    view.params().forEach(
        (name, field) -> {
          var given = params.get(view.name() + "." + name);
          if (given != null) {
            p.put(name, given);
          } else if (field.required()) {
            p.put(name, "a");
          }
        });
    var answer = call("GET", "/views/" + view.name() + query(p), null);
    if (answer.ok(200, "view " + view.name())) {
      shape("view " + view.name(), answer.body(), view.shape());
    }
  }

  // ── shapes ───────────────────────────────────────────────────────────────────────────────

  private void shape(String where, JsonNode node, Map<String, FieldSpec> fields) {
    checks++;
    if (node == null || !node.isObject()) {
      problem(where + ": expected an object");
      return;
    }
    for (var e : fields.entrySet()) {
      var name = e.getKey();
      var field = e.getValue();
      var value = node.get(name);
      if (field.secret()) {
        if (value != null && !value.isNull()) {
          problem(where + ": the secret field " + name + " must never be returned");
        }
        continue;
      }
      if (value == null || value.isNull()) {
        if (field.required() || field.readOnly() && "boolean".equals(field.type())) {
          problem(where + ": the field " + name + " is missing");
        }
        continue;
      }
      var wrong = typeProblem(field, value);
      if (wrong != null) {
        problem(where + "." + name + ": " + wrong);
      }
      if ("object".equals(field.type())) {
        shape(where + "." + name, value, field.fields());
      }
      if ("array".equals(field.type()) && field.items() != null && "object".equals(field.items().type())) {
        for (var item : value) {
          shape(where + "." + name + "[]", item, field.items().fields());
        }
      }
    }
  }

  static String typeProblem(FieldSpec field, JsonNode value) {
    return switch (field.type()) {
      case "integer" -> value.isIntegralNumber() ? null : "expected an integer, got " + value;
      case "number", "money" -> value.isNumber() ? null : "expected a number, got " + value;
      case "boolean" -> value.isBoolean() ? null : "expected true/false, got " + value;
      case "array" -> value.isArray() ? null : "expected a list, got " + value;
      case "object" -> value.isObject() ? null : "expected an object, got " + value;
      case "enum" ->
          value.isTextual() && field.values().contains(value.asText())
              ? null
              : "expected one of " + field.values() + ", got " + value;
      case "date" -> value.isTextual() && value.asText().matches("\\d{4}-\\d{2}-\\d{2}") ? null : "expected an ISO date, got " + value;
      case "datetime" ->
          value.isTextual() && value.asText().matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}.*")
              ? null
              : "expected an ISO date-time, got " + value;
      case "json" -> null;
      default -> value.isTextual() || value.isNumber() ? null : "expected text, got " + value;
    };
  }

  static Map<String, Object> sample(Map<String, FieldSpec> fields) {
    var out = new LinkedHashMap<String, Object>();
    fields.forEach(
        (name, f) -> {
          if (f.readOnly()) {
            return;
          }
          Object value =
              switch (f.type()) {
                case "integer" -> 1;
                case "number", "money" -> 1.5;
                case "boolean" -> false;
                case "enum" -> f.values().get(0);
                case "email" -> "verifier@example.com";
                case "url" -> "https://example.com";
                case "date" -> "2027-01-15";
                case "datetime" -> "2027-01-15T10:00:00";
                case "duration" -> "PT1H";
                case "array" -> List.of();
                case "object", "json" -> Map.of();
                case "ref" -> null;
                default -> "Contract check " + name;
              };
          if (value != null) {
            out.put(name, value);
          }
        });
    return out;
  }

  // ── http ─────────────────────────────────────────────────────────────────────────────────

  /** The params a resource always needs (the settings' scope); null when one cannot be made up. */
  private Map<String, String> requiredParams(ResourceSpec resource) {
    var out = new LinkedHashMap<String, String>();
    for (var e : resource.params().entrySet()) {
      var given = params.get(resource.name() + "." + e.getKey());
      if (given == null && e.getValue().required()) {
        // take the first record of a resource listing possible values (settings → setting-scopes)
        given = firstKeyOfAnotherResource(resource, e.getKey());
      }
      if (given == null) {
        if (e.getValue().required()) {
          problem(resource.name() + ": give --param " + resource.name() + "." + e.getKey() + "=… to check it");
          return null;
        }
        continue;
      }
      out.put(e.getKey(), given);
    }
    return out;
  }

  private String firstKeyOfAnotherResource(ResourceSpec resource, String param) {
    var description = resource.params().get(param).description();
    if (description == null) {
      return null;
    }
    for (var other : contract.resources()) {
      if (other != resource && description.contains(other.name()) && other.offers("list")) {
        var answer = call("GET", "/" + other.name() + "?page=0&size=1", null);
        if (answer.status() == 200 && answer.body() != null && answer.body().path("items").size() > 0) {
          return answer.body().path("items").get(0).path(other.key()).asText(null);
        }
      }
    }
    return null;
  }

  private record Answer(int status, JsonNode body, ContractVerifier verifier) {
    boolean ok(int expected, String what) {
      verifier.checks++;
      if (status != expected) {
        var message = body == null ? "" : body.path("message").asText("");
        verifier.problem(what + ": expected " + expected + ", got " + status + (message.isBlank() ? "" : " (" + message + ")"));
        return false;
      }
      return true;
    }
  }

  private Answer call(String method, String path, Object body) {
    try {
      var builder =
          HttpRequest.newBuilder(URI.create(baseUrl + path))
              .timeout(Duration.ofSeconds(20))
              .header("Accept", "application/json");
      headers.forEach(builder::header);
      if (body != null) {
        builder.header("Content-Type", "application/json");
        builder.method(method, HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
      } else {
        builder.method(method, HttpRequest.BodyPublishers.noBody());
      }
      var response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
      JsonNode parsed = null;
      if (response.body() != null && !response.body().isBlank()) {
        try {
          parsed = json.readTree(response.body());
        } catch (IOException e) {
          problem(method + " " + path + ": the answer is not JSON");
        }
      }
      return new Answer(response.statusCode(), parsed, this);
    } catch (IOException e) {
      problem(method + " " + path + ": " + e.getMessage());
      return new Answer(-1, null, this);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return new Answer(-1, null, this);
    }
  }

  private void problem(String text) {
    problems.add(text);
  }

  private static Map<String, String> merge(Map<String, String> a, Map<String, String> b) {
    var out = new LinkedHashMap<>(a);
    out.putAll(b);
    return out;
  }

  private static String query(Map<String, String> p) {
    if (p.isEmpty()) {
      return "";
    }
    var parts = new ArrayList<String>();
    p.forEach((k, v) -> parts.add(enc(k) + "=" + enc(v)));
    return "?" + String.join("&", parts);
  }

  private static String enc(String text) {
    return URLEncoder.encode(text, StandardCharsets.UTF_8).replace("+", "%20");
  }

  // ── command line ─────────────────────────────────────────────────────────────────────────

  public static void main(String[] args) {
    String contractFile = null;
    String baseUrl = null;
    var writes = false;
    var headers = new LinkedHashMap<String, String>();
    var params = new LinkedHashMap<String, String>();
    for (int i = 0; i < args.length; i++) {
      switch (args[i]) {
        case "--contract" -> contractFile = args[++i];
        case "--base-url" -> baseUrl = args[++i];
        case "--writes" -> writes = true;
        case "--header" -> {
          var h = args[++i].split(":", 2);
          headers.put(h[0].trim(), h[1].trim());
        }
        case "--param" -> {
          var p = args[++i].split("=", 2);
          params.put(p[0], p[1]);
        }
        default -> throw new IllegalArgumentException("Unknown option " + args[i]);
      }
    }
    if (contractFile == null || baseUrl == null) {
      System.err.println("usage: ContractVerifier --contract app-template.yaml --base-url URL [--writes] [--header 'K: V'] [--param resource.param=value]");
      System.exit(2);
    }
    var verifier =
        new ContractVerifier(AppTemplateContract.load(Path.of(contractFile)), baseUrl, headers, params);
    var problems = verifier.verify(writes);
    problems.forEach(p -> System.out.println("✗ " + p));
    System.out.println(
        (problems.isEmpty() ? "✓ passes" : "✗ " + problems.size() + " problem(s)")
            + " — " + verifier.checks() + " checks against " + baseUrl);
    System.exit(problems.isEmpty() ? 0 : 1);
  }
}
