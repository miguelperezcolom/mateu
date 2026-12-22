package io.mateu;

import io.mateu.core.infra.ClientMetrics;
import java.io.ByteArrayOutputStream;
import java.security.Principal;
import java.util.Optional;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebFilter;
import org.springframework.web.server.WebFilterChain;
import reactor.core.publisher.Mono;

/**
 * {@code POST <baseUrl>/mateu/v3/client-metrics} on WebFlux: Real User Monitoring reports, recorded
 * by {@link ClientMetrics} (404 unless {@code mateu.rum.enabled=true}). A filter like {@link
 * MateuClientLogWebFilter}, ordered after Spring Security's chain (-100).
 */
@Component
@Order(0)
public class MateuClientMetricsWebFilter implements WebFilter {

  private static String clientAddress(ServerWebExchange exchange) {
    var remote = exchange.getRequest().getRemoteAddress();
    return remote == null ? null : remote.getHostString();
  }

  @Override
  public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
    var request = exchange.getRequest();
    if (!HttpMethod.POST.equals(request.getMethod())
        || !ClientMetrics.isEndpoint(request.getPath().value())) {
      return chain.filter(exchange);
    }
    var response = exchange.getResponse();
    if (!ClientMetrics.enabled()) {
      response.setStatusCode(HttpStatus.NOT_FOUND);
      return response.setComplete();
    }
    if (ClientMetrics.tooLarge(request.getHeaders().getContentLength())) {
      response.setStatusCode(HttpStatus.PAYLOAD_TOO_LARGE);
      return response.setComplete();
    }
    Mono<byte[]> body =
        request
            .getBody()
            .reduceWith(
                ByteArrayOutputStream::new,
                (out, buffer) -> {
                  try {
                    int room = ClientMetrics.MAX_BODY_BYTES + 1 - out.size();
                    if (room > 0) {
                      byte[] bytes = new byte[Math.min(room, buffer.readableByteCount())];
                      buffer.read(bytes);
                      out.writeBytes(bytes);
                    }
                    return out;
                  } finally {
                    DataBufferUtils.release(buffer);
                  }
                })
            .map(ByteArrayOutputStream::toByteArray)
            .defaultIfEmpty(new byte[0]);
    Mono<Optional<String>> user =
        exchange
            .getPrincipal()
            .map(Principal::getName)
            .map(Optional::of)
            .defaultIfEmpty(Optional.empty());
    return Mono.zip(body, user)
        .map(t -> ClientMetrics.handle(t.getT1(), t.getT2().orElse(null), clientAddress(exchange)))
        .onErrorReturn(ClientMetrics.BAD_REQUEST)
        .flatMap(
            status -> {
              response.setStatusCode(HttpStatus.valueOf(status));
              return response.setComplete();
            });
  }
}
