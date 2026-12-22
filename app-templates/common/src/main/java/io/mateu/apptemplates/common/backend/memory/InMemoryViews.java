package io.mateu.apptemplates.common.backend.memory;

import io.mateu.apptemplates.common.backend.BackendException;
import io.mateu.apptemplates.common.backend.Json;
import io.mateu.apptemplates.common.backend.ViewPort;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;

/** The contract's views, each computed in memory from the sample data. */
public class InMemoryViews implements ViewPort {

  private final Map<String, Function<Map<String, String>, Object>> views = new LinkedHashMap<>();

  public InMemoryViews view(String name, Function<Map<String, String>, Object> answer) {
    views.put(name, answer);
    return this;
  }

  @Override
  public <T> T view(String name, Map<String, String> params, Class<T> type) {
    var answer = views.get(name);
    if (answer == null) {
      throw BackendException.notFound("View " + name);
    }
    var value = answer.apply(params == null ? Map.of() : params);
    return type.isInstance(value) ? type.cast(value) : Json.convert(value, type);
  }

  /** The raw answer, as the REST binding serves it. */
  public Object raw(String name, Map<String, String> params) {
    var answer = views.get(name);
    if (answer == null) {
      throw BackendException.notFound("View " + name);
    }
    return answer.apply(params == null ? Map.of() : params);
  }
}
