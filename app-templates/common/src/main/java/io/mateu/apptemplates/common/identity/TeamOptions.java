package io.mateu.apptemplates.common.identity;

import io.mateu.apptemplates.common.backend.Backend;
import org.springframework.stereotype.Component;

/** Options and labels of a reference to {@code teams}. */
@Component
public class TeamOptions extends PortOptions<Team> {

  public TeamOptions(Backend backend) {
    super(backend, "teams", Team.class);
  }
}
