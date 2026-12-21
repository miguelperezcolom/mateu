package io.mateu;

import io.mateu.core.infra.security.bff.BffAuthEndpoint;
import org.springframework.http.ResponseEntity;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * {@code GET|POST <base>/mateu/auth/bff/**} on WebFlux: the HTTP shell of {@link BffAuthEndpoint}
 * (the server half of a {@code bff} sign-in provider), off the event loop — it may call the
 * identity provider.
 */
@RestController
public class MateuBffController {

  private final BffAuthEndpoint endpoint = new BffAuthEndpoint();

  @RequestMapping(
      value = BffAuthEndpoint.PATH + "/**",
      method = {RequestMethod.GET, RequestMethod.POST})
  public Mono<ResponseEntity<String>> bff(ServerHttpRequest request) {
    return Mono.fromCallable(
            () -> {
              var answer =
                  endpoint.handle(
                      BffAuthEndpoint.opOf(request.getPath().value()),
                      BffAuthEndpoint.request(
                          request.getMethod().name(),
                          request.getURI().getScheme(),
                          request.getPath().contextPath().value(),
                          request.getHeaders()::getFirst,
                          request.getQueryParams()::getFirst));
              var response = ResponseEntity.status(answer.status());
              answer
                  .headers()
                  .forEach((name, values) -> response.header(name, values.toArray(String[]::new)));
              return response.body(answer.body());
            })
        .subscribeOn(Schedulers.boundedElastic());
  }
}
