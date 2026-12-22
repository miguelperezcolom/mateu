package io.mateu.apptemplates.common.backend.http;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.apptemplates.common.backend.ActionResult;
import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.BatchResult;
import io.mateu.apptemplates.common.backend.Json;
import io.mateu.apptemplates.common.backend.PageResult;
import io.mateu.apptemplates.common.backend.Query;
import io.mateu.apptemplates.common.backend.ResourcePort;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * ONE generic client for every contract resource over binding v1 — templates write no HTTP code
 * per resource. Works against any backend that passes {@code ContractVerifier}.
 */
public class HttpResource<T> implements ResourcePort<T> {

  private final String name;
  private final Class<T> type;
  private final HttpTransport http;

  public HttpResource(String name, Class<T> type, HttpTransport http) {
    this.name = name;
    this.type = type;
    this.http = http;
  }

  @Override
  public String name() {
    return name;
  }

  @Override
  public Class<T> type() {
    return type;
  }

  @Override
  public PageResult<T> list(Query query) {
    var params = new LinkedHashMap<String, String>();
    params.putAll(query.params());
    params.putAll(query.filters());
    params.put("q", query.q());
    params.put("page", String.valueOf(query.page()));
    params.put("size", String.valueOf(query.size()));
    if (query.sort() != null && !query.sort().isBlank()) {
      params.put("sort", query.sort() + (query.descending() ? ",desc" : ",asc"));
    }
    return page(http.get("/" + name, params), type);
  }

  @Override
  public Optional<T> get(String key, Map<String, String> params) {
    try {
      return Optional.ofNullable(
          Json.convert(http.get("/" + name + "/" + HttpTransport.encode(key), params), type));
    } catch (BackendException e) {
      if (e.status() == 404) {
        return Optional.empty();
      }
      throw e;
    }
  }

  @Override
  public T create(T item) {
    return Json.convert(http.send("POST", "/" + name, item), type);
  }

  @Override
  public T update(String key, T item, Map<String, String> params) {
    return Json.convert(
        http.send(
            "PUT", "/" + name + "/" + HttpTransport.encode(key) + HttpTransport.queryString(params), item),
        type);
  }

  @Override
  public void delete(String key) {
    http.send("DELETE", "/" + name + "/" + HttpTransport.encode(key), null);
  }

  @Override
  public ActionResult act(
      String key, String action, Map<String, Object> input, Map<String, String> params) {
    var answer =
        http.send(
            "POST",
            "/" + name + "/" + HttpTransport.encode(key) + "/actions/" + action
                + HttpTransport.queryString(params),
            Map.of("input", input == null ? Map.of() : input));
    return actionResult(answer);
  }

  @Override
  public BatchResult actOnSelection(List<String> keys, String action, Map<String, Object> input) {
    var answer =
        http.send(
            "POST",
            "/" + name + "/actions/" + action,
            Map.of("ids", keys, "input", input == null ? Map.of() : input));
    return Json.convert(answer, BatchResult.class);
  }

  @Override
  public ActionResult actOnCollection(String action, Map<String, Object> input) {
    // a collection action's item is whatever it made (a bulk operation, an export), not one of
    // this resource's records: it is passed on as the backend's JSON tree
    var answer =
        http.send(
            "POST", "/" + name + "/actions/" + action, Map.of("input", input == null ? Map.of() : input));
    if (answer == null) {
      return ActionResult.message(null);
    }
    var item = answer.get("item");
    return new ActionResult(answer.path("message").asText(null), item == null || item.isNull() ? null : item);
  }

  @Override
  public <C> PageResult<C> children(String key, String child, Class<C> childType, int page, int size) {
    return page(
        http.get(
            "/" + name + "/" + HttpTransport.encode(key) + "/" + child,
            Map.of("page", String.valueOf(page), "size", String.valueOf(size))),
        childType);
  }

  private ActionResult actionResult(JsonNode answer) {
    if (answer == null) {
      return ActionResult.message(null);
    }
    var item = answer.get("item");
    return new ActionResult(
        answer.path("message").asText(null),
        item == null || item.isNull() ? null : Json.convert(item, type));
  }

  static <C> PageResult<C> page(JsonNode answer, Class<C> type) {
    if (answer == null || !answer.path("items").isArray()) {
      throw new BackendException(502, "The backend did not answer a list envelope {items, total}");
    }
    var items = new ArrayList<C>();
    for (var node : answer.path("items")) {
      items.add(Json.convert(node, type));
    }
    return new PageResult<>(items, answer.path("total").asLong(items.size()));
  }
}
