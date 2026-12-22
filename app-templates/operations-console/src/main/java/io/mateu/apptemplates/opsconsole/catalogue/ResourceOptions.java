package io.mateu.apptemplates.opsconsole.catalogue;

import io.mateu.apptemplates.common.backend.Backend;
import io.mateu.apptemplates.common.identity.PortOptions;
import io.mateu.apptemplates.opsconsole.model.Resource;
import org.springframework.stereotype.Component;

/** Options and labels of a reference to {@code resources}. */
@Component
public class ResourceOptions extends PortOptions<Resource> {

  public ResourceOptions(Backend backend) {
    super(backend, "resources", Resource.class);
  }
}
