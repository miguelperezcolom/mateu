package io.mateu;

import io.mateu.core.infra.SecurityHeaders;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/**
 * The browser security headers ({@link SecurityHeaders}, {@code mateu.security-headers.*}) on every
 * response, written just before it is committed and only where the application (or Spring Security)
 * has not set the header itself.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class MateuSecurityHeadersWebFilter implements WebFilter {

  private final SecurityHeaders headers;

  public MateuSecurityHeadersWebFilter(Environment environment) {
    this.headers = SecurityHeaders.of(environment::getProperty);
  }

  @Override
  public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
    if (!headers.headers().isEmpty()) {
      var response = exchange.getResponse();
      response.beforeCommit(
          () -> {
            var out = response.getHeaders();
            headers
                .headers()
                .forEach(
                    (name, value) -> {
                      if (!out.containsHeader(name)) {
                        out.set(name, value);
                      }
                    });
            return Mono.empty();
          });
    }
    return chain.filter(exchange);
  }
}
