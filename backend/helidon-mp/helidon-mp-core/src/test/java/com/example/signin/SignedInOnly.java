package com.example.signin;

import jakarta.annotation.Priority;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.Priorities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.util.List;

@Provider
@Priority(Priorities.AUTHORIZATION)
@ApplicationScoped
public class SignedInOnly implements ContainerRequestFilter {

  @Override
  public void filter(ContainerRequestContext request) {
    var open =
        List.of("GET", "HEAD", "OPTIONS").contains(request.getMethod())
            || request.getUriInfo().getPath().startsWith("mateu/auth/bff/");
    if (!open && request.getSecurityContext().getUserPrincipal() == null) {
      request.abortWith(Response.status(Response.Status.UNAUTHORIZED).build());
    }
  }
}
