package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import org.springframework.stereotype.Component;

/** Options and labels of a reference to {@code users}. */
@Component
public class UserOptions extends PortOptions<User> {

  public UserOptions(Backend backend) {
    super(backend, "users", User.class);
  }
}
