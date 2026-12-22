package io.mateu.apptemplates.common.backend;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A list request of binding v1: free text {@code q}, a 0-based page, a sort, filters (a
 * multi-valued one comma-separated, ranges as {@code <field>_from} / {@code <field>_to}) and the
 * resource's required params (the settings' {@code scope}).
 */
public record Query(
    String q,
    int page,
    int size,
    String sort,
    boolean descending,
    Map<String, String> filters,
    Map<String, String> params) {

  public static final int DEFAULT_SIZE = 20;

  public Query {
    size = size <= 0 ? DEFAULT_SIZE : size;
    page = Math.max(page, 0);
    filters = filters == null ? Map.of() : Map.copyOf(filters);
    params = params == null ? Map.of() : Map.copyOf(params);
  }

  public static Query all() {
    return new Query(null, 0, 10_000, null, false, Map.of(), Map.of());
  }

  public static Query page(int page, int size) {
    return new Query(null, page, size, null, false, Map.of(), Map.of());
  }

  public Query withParam(String name, String value) {
    var p = new LinkedHashMap<>(params);
    p.put(name, value);
    return new Query(q, page, size, sort, descending, filters, p);
  }

  public Query withParams(Map<String, String> more) {
    var p = new LinkedHashMap<>(params);
    p.putAll(more);
    return new Query(q, page, size, sort, descending, filters, p);
  }

  public Query withFilter(String name, String value) {
    var f = new LinkedHashMap<>(filters);
    if (value == null || value.isBlank()) {
      f.remove(name);
    } else {
      f.put(name, value);
    }
    return new Query(q, page, size, sort, descending, f, params);
  }

  public Query withText(String text) {
    return new Query(text, page, size, sort, descending, filters, params);
  }
}
