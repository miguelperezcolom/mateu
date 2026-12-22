package io.mateu;

import io.mateu.core.infra.ClientMetrics;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.security.Principal;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * {@code POST <baseUrl>/mateu/v3/client-metrics}: Real User Monitoring reports, recorded by {@link
 * ClientMetrics} (404 unless {@code mateu.rum.enabled=true}). A filter for the same reason as
 * {@link MateuClientLogFilter} — the endpoint lives under every UI's base URL — and ordered like
 * it, after Spring Security's chain, so it is protected exactly like the other {@code /mateu/v3}
 * calls.
 */
@Component
@Order(0)
public class MateuClientMetricsFilter extends OncePerRequestFilter {

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !"POST".equalsIgnoreCase(request.getMethod())
        || !ClientMetrics.isEndpoint(request.getRequestURI());
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if (!ClientMetrics.enabled()) {
      response.setStatus(ClientMetrics.NOT_FOUND);
      return;
    }
    if (ClientMetrics.tooLarge(request.getContentLengthLong())) {
      response.setStatus(ClientMetrics.PAYLOAD_TOO_LARGE);
      return;
    }
    byte[] body;
    try {
      body = request.getInputStream().readNBytes(ClientMetrics.MAX_BODY_BYTES + 1);
    } catch (IOException e) {
      response.setStatus(ClientMetrics.BAD_REQUEST);
      return;
    }
    Principal principal = request.getUserPrincipal();
    response.setStatus(
        ClientMetrics.handle(
            body, principal != null ? principal.getName() : null, request.getRemoteAddr()));
  }
}
