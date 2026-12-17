package io.mateu;

import io.mateu.core.infra.SecurityHeaders;
import io.micronaut.context.env.Environment;
import io.micronaut.core.order.Ordered;
import io.micronaut.http.HttpRequest;
import io.micronaut.http.MutableHttpResponse;
import io.micronaut.http.annotation.ResponseFilter;
import io.micronaut.http.annotation.ServerFilter;
import io.micronaut.http.filter.ServerFilterPhase;

/**
 * The browser security headers ({@link SecurityHeaders}, {@code mateu.security-headers.*}) on every
 * response, where the application has not set the header itself.
 */
@ServerFilter(ServerFilter.MATCH_ALL_PATTERN)
public class MateuSecurityHeadersServerFilter implements Ordered {

  private final SecurityHeaders headers;

  @jakarta.inject.Inject
  public MateuSecurityHeadersServerFilter(Environment environment) {
    this.headers =
        SecurityHeaders.of(name -> environment.getProperty(name, String.class).orElse(null));
  }

  @Override
  public int getOrder() {
    return ServerFilterPhase.FIRST.before();
  }

  @ResponseFilter
  public void headers(HttpRequest<?> request, MutableHttpResponse<?> response) {
    headers
        .headers()
        .forEach(
            (name, value) -> {
              if (!response.getHeaders().contains(name)) {
                response.header(name, value);
              }
            });
  }
}
