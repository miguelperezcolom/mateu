package io.mateu.apptemplates.common.backend.http;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.Json;
import io.mateu.apptemplates.common.security.Callers;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The wire of binding v1: JSON over HTTP to {@code baseUrl}, forwarding the caller's {@code
 * Authorization} header (the backend authenticates the caller, as for any other client). A
 * non-2xx answer becomes a {@link BackendException} carrying the backend's {@code message}.
 */
public final class HttpTransport {

  private final String baseUrl;
  private final HttpClient client;

  public HttpTransport(String baseUrl) {
    this.baseUrl = baseUrl.replaceAll("/+$", "");
    this.client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  }

  public String baseUrl() {
    return baseUrl;
  }

  public JsonNode get(String path, Map<String, String> query) {
    return send("GET", path + queryString(query), null);
  }

  public JsonNode send(String method, String path, Object body) {
    var builder =
        HttpRequest.newBuilder(URI.create(baseUrl + path))
            .timeout(Duration.ofSeconds(20))
            .header("Accept", "application/json");
    var authorization = Callers.authorization();
    if (authorization != null) {
      builder.header("Authorization", authorization);
    }
    if (body != null) {
      builder.header("Content-Type", "application/json");
      builder.method(method, HttpRequest.BodyPublishers.ofString(Json.write(body)));
    } else {
      builder.method(method, HttpRequest.BodyPublishers.noBody());
    }
    try {
      var response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
      var text = response.body();
      if (response.statusCode() >= 300) {
        String message = null;
        try {
          message = Json.MAPPER.readTree(text).path("message").asText(null);
        } catch (IOException ignored) {
          // not JSON: say what the status was
        }
        throw new BackendException(
            response.statusCode(),
            message != null ? message : "The backend answered " + response.statusCode());
      }
      return text == null || text.isBlank() ? null : Json.MAPPER.readTree(text);
    } catch (IOException e) {
      throw new BackendException(502, "The backend at " + baseUrl + " cannot be reached");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new BackendException(503, "Interrupted while calling the backend");
    }
  }

  /** Encodes a path segment or a query value: a space is %20 (URLEncoder's + only means a space in a query). */
  static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }

  static String queryString(Map<String, String> query) {
    var parts =
        query.entrySet().stream()
            .filter(e -> e.getValue() != null && !e.getValue().isBlank())
            .map(e -> encode(e.getKey()) + "=" + encode(e.getValue()))
            .collect(Collectors.joining("&"));
    return parts.isEmpty() ? "" : "?" + parts;
  }
}
