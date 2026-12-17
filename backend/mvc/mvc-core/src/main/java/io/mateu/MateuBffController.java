package io.mateu;

import io.mateu.core.infra.security.bff.BffAuthEndpoint;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET|POST <base>/mateu/auth/bff/**} on Spring MVC: the HTTP shell of {@link
 * BffAuthEndpoint} (the server half of a {@code bff} sign-in provider).
 */
@RestController
public class MateuBffController {

  private final BffAuthEndpoint endpoint = new BffAuthEndpoint();

  @RequestMapping(
      value = BffAuthEndpoint.PATH + "/**",
      method = {RequestMethod.GET, RequestMethod.POST})
  public ResponseEntity<String> bff(HttpServletRequest request) {
    var answer =
        endpoint.handle(
            BffAuthEndpoint.opOf(request.getRequestURI()),
            BffAuthEndpoint.request(
                request.getMethod(),
                request.getScheme(),
                request.getContextPath(),
                request::getHeader,
                request::getParameter));
    var response = ResponseEntity.status(answer.status());
    answer
        .headers()
        .forEach((name, values) -> response.header(name, values.toArray(String[]::new)));
    return response.body(answer.body());
  }
}
