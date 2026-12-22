package io.mateu.apptemplates.common.backend.http;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.backend.ResourcePort;
import io.mateu.apptemplates.common.contract.AppTemplateContract;
import java.util.LinkedHashMap;
import java.util.Map;

/** A whole {@link Backend} over HTTP: one {@link HttpResource} per contract resource. */
public final class HttpBackends {

  private HttpBackends() {}

  /**
   * @param baseUrl where the backend roots binding v1, e.g. {@code https://admin.example.com/api}
   * @param types the Java record of each contract resource
   */
  public static Backend create(
      AppTemplateContract contract, String baseUrl, Map<String, Class<?>> types) {
    var http = new HttpTransport(baseUrl);
    var ports = new LinkedHashMap<String, ResourcePort<?>>();
    for (var resource : contract.resources()) {
      var type = types.get(resource.name());
      if (type == null) {
        throw new IllegalStateException("No Java type for contract resource " + resource.name());
      }
      ports.put(resource.name(), port(resource.name(), type, http));
    }
    return new Backend(contract, ports, new HttpViews(http));
  }

  private static <T> HttpResource<T> port(String name, Class<T> type, HttpTransport http) {
    return new HttpResource<>(name, type, http);
  }
}
