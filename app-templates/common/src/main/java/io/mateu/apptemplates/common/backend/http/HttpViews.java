package io.mateu.apptemplates.common.backend.http;

import io.mateu.apptemplates.common.backend.Json;
import io.mateu.apptemplates.common.backend.ViewPort;
import java.util.Map;

/** The contract's views over binding v1: {@code GET /views/{view}?{params}}. */
public class HttpViews implements ViewPort {

  private final HttpTransport http;

  public HttpViews(HttpTransport http) {
    this.http = http;
  }

  @Override
  public <T> T view(String name, Map<String, String> params, Class<T> type) {
    return Json.convert(http.get("/views/" + name, params == null ? Map.of() : params), type);
  }
}
