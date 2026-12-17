package io.mateu;

import io.mateu.core.infra.SecurityHeaders;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The browser security headers ({@link SecurityHeaders}, {@code mateu.security-headers.*}) on every
 * response. Added before the request is handled, so a header the application (or Spring Security)
 * sets later replaces Mateu's.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class MateuSecurityHeadersFilter extends OncePerRequestFilter {

  private final SecurityHeaders headers;

  public MateuSecurityHeadersFilter(Environment environment) {
    this.headers = SecurityHeaders.of(environment::getProperty);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    headers
        .headers()
        .forEach(
            (name, value) -> {
              if (!response.containsHeader(name)) {
                response.setHeader(name, value);
              }
            });
    filterChain.doFilter(request, response);
  }
}
