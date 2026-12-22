package io.mateu.apptemplates.common.security;

import java.util.List;

/** Who is calling the backend: a name to audit and the roles the contract's access rules read. */
public record Caller(String name, List<String> roles) {

  public static final Caller ANONYMOUS = new Caller("anonymous", List.of());

  public Caller {
    roles = roles == null ? List.of() : List.copyOf(roles);
  }
}
