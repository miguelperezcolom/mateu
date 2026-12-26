package io.mateu.core.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * A case of several requests in a row: {@code request.json} is {@code {"upstream": {"<path?query>":
 * <json>}, "steps": [{"name", "route"?, "actionId"?, "parameters"?, "componentState"?}]}} and the
 * golden {@code {"<name>": <answer>}}. {@code upstream} is what the service behind the proxied
 * sources answers (anything else is a 404). In the parameters, {@code <seal:N>} is the seal row N
 * of the last rows answered carries for the column {@code _sourceId} names, and {@code
 * <tampered:N>} the same one altered.
 */
final class WireSteps {

  private static final Pattern SEAL = Pattern.compile("<(seal|tampered):(\\d+)>");

  private WireSteps() {}

  static JsonNode run(
      TestMateu mateu,
      ObjectMapper mapper,
      JsonNode request,
      String route,
      Function<String, Class<?>> types,
      Function<Object, JsonNode> raw,
      Function<Object, JsonNode> answer)
      throws IOException {
    var before = System.getProperty("mateu.self-base-url");
    var upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          var body = request.path("upstream").path(exchange.getRequestURI().toString());
          var bytes =
              (body.isMissingNode() ? "{}" : body.toString()).getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(body.isMissingNode() ? 404 : 200, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    upstream.start();
    System.setProperty(
        "mateu.self-base-url", "http://127.0.0.1:" + upstream.getAddress().getPort());
    try {
      var out = mapper.createObjectNode();
      JsonNode rows = null;
      for (var step : request.get("steps")) {
        var path = step.path("route").asText(route);
        var action = step.path("actionId").asText("");
        var increment =
            action.isEmpty()
                ? mateu.sync(path)
                : mateu.run(
                    RunActionRqDto.builder()
                        .route(path)
                        .actionId(action)
                        .serverSideType(types.apply(path).getName())
                        .componentState(mapOf(mapper, step.path("componentState")))
                        .parameters(sealed(mapper, step.path("parameters"), rows))
                        .build());
        var sent = raw.apply(increment);
        if (!sent.findPath("content").isMissingNode() && !action.startsWith("__")) {
          rows = sent.findPath("content");
        }
        out.set(step.get("name").asText(), answer.apply(increment));
      }
      return out;
    } finally {
      upstream.stop(0);
      if (before == null) {
        System.clearProperty("mateu.self-base-url");
      } else {
        System.setProperty("mateu.self-base-url", before);
      }
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> mapOf(ObjectMapper mapper, JsonNode node) {
    return node.isObject() ? mapper.convertValue(node, Map.class) : Map.of();
  }

  private static Map<String, Object> sealed(ObjectMapper mapper, JsonNode parameters, JsonNode rows)
      throws IOException {
    var sourceId = parameters.path("_sourceId").asText("");
    var column = sourceId.substring(sourceId.lastIndexOf('.') + 1);
    var text =
        SEAL.matcher(parameters.toString())
            .replaceAll(
                match -> {
                  var seal =
                      rows.path(Integer.parseInt(match.group(2)))
                          .path("_seals")
                          .path(column)
                          .asText();
                  if (seal.isEmpty() && rows.path(0).has(column) && !rows.path(0).has("_seals")) {
                    return "none"; // to a renderer that does not load later there is nothing to
                    // seal
                  }
                  if (seal.isEmpty()) {
                    throw new IllegalStateException("no seal for " + sourceId + " in " + rows);
                  }
                  return "seal".equals(match.group(1)) ? seal : altered(seal);
                });
    return mapOf(mapper, mapper.readTree(text));
  }

  private static String altered(String seal) {
    return (seal.charAt(0) == 'A' ? 'B' : 'A') + seal.substring(1);
  }
}
