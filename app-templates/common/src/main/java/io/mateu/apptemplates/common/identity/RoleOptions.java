package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import org.springframework.stereotype.Component;

/** Options and labels of a reference to {@code roles}. */
@Component
public class RoleOptions extends PortOptions<Role> {

  public RoleOptions(Backend backend) {
    super(backend, "roles", Role.class);
  }
}
