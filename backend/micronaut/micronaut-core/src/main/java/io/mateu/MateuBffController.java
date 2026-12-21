package io.mateu;

import io.mateu.core.infra.PublicBase;
import io.mateu.core.infra.security.bff.BffAuthEndpoint;
import io.micronaut.http.HttpRequest;
import io.micronaut.http.HttpResponse;
import io.micronaut.http.HttpStatus;
import io.micronaut.http.MediaType;
import io.micronaut.http.annotation.Controller;
import io.micronaut.http.annotation.Get;
import io.micronaut.http.annotation.PathVariable;
import io.micronaut.http.annotation.Post;
import io.micronaut.scheduling.TaskExecutors;
import io.micronaut.scheduling.annotation.ExecuteOn;

/**
 * {@code GET|POST <base>/mateu/auth/bff/**} on Micronaut: the HTTP shell of {@link BffAuthEndpoint}
 * (the server half of a {@code bff} sign-in provider).
 */
@Controller(BffAuthEndpoint.PATH)
public class MateuBffController {

  private final BffAuthEndpoint endpoint = new BffAuthEndpoint();

  @Get("/{+op}")
  @ExecuteOn(TaskExecutors.BLOCKING)
  public HttpResponse<String> get(@PathVariable String op, HttpRequest<?> request) {
    return answer(op, request);
  }

  @Post(value = "/{+op}", consumes = MediaType.ALL)
  @ExecuteOn(TaskExecutors.BLOCKING)
  public HttpResponse<String> post(@PathVariable String op, HttpRequest<?> request) {
    return answer(op, request);
  }

  private HttpResponse<String> answer(String op, HttpRequest<?> request) {
    var answer =
        endpoint.handle(
            op,
            BffAuthEndpoint.request(
                request.getMethodName(),
                BffAuthEndpoint.schemeOf(request.isSecure()),
                PublicBase.configuredContextPath(),
                request.getHeaders()::get,
                request.getParameters()::get));
    var response = HttpResponse.<String>status(HttpStatus.valueOf(answer.status()));
    answer.headers().forEach((name, values) -> values.forEach(v -> response.header(name, v)));
    return response.body(answer.body());
  }
}
