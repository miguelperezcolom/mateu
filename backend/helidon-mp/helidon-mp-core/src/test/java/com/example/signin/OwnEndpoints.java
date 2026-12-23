package com.example.signin;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.PATCH;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;

/** Endpoints of the application's own, which the guide's rule covers too. */
@Path("/own/thing")
@ApplicationScoped
public class OwnEndpoints {

  @PUT
  public String put() {
    return "ran";
  }

  @PATCH
  public String patch() {
    return "ran";
  }

  @DELETE
  public String delete() {
    return "ran";
  }
}
