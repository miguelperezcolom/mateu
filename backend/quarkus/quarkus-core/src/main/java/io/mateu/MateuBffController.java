package io.mateu;

import io.mateu.core.infra.PublicBase;
import io.mateu.core.infra.security.bff.BffAuthEndpoint;
import io.smallrye.common.annotation.Blocking;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;

/**
 * {@code GET|POST <base>/mateu/auth/bff/**} on JAX-RS: the HTTP shell of {@link BffAuthEndpoint}
 * (the server half of a {@code bff} sign-in provider).
 */
@ApplicationScoped
@Path(BffAuthEndpoint.PATH)
public class MateuBffController {

  private final BffAuthEndpoint endpoint = new BffAuthEndpoint();

  @GET
  @Blocking
  @Path("{op: .+}")
  public Response get(
      @PathParam("op") String op, @Context HttpHeaders headers, @Context UriInfo uriInfo) {
    return answer("GET", op, headers, uriInfo);
  }

  @POST
  @Blocking
  @Path("{op: .+}")
  public Response post(
      @PathParam("op") String op, @Context HttpHeaders headers, @Context UriInfo uriInfo) {
    return answer("POST", op, headers, uriInfo);
  }

  private Response answer(String method, String op, HttpHeaders headers, UriInfo uriInfo) {
    var answer =
        endpoint.handle(
            op,
            BffAuthEndpoint.request(
                method,
                uriInfo.getRequestUri().getScheme(),
                PublicBase.configuredContextPath(),
                headers::getHeaderString,
                uriInfo.getQueryParameters()::getFirst));
    var response = Response.status(answer.status()).entity(answer.body());
    answer.headers().forEach((name, values) -> values.forEach(v -> response.header(name, v)));
    return response.build();
  }
}
