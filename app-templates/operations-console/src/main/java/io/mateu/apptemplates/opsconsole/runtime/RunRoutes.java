package io.mateu.apptemplates.opsconsole.runtime;

import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.util.List;
import org.springframework.stereotype.Component;

/** The run page's own URL, {@code runtime/run/:id}: the way in from a row, an incident, a search hit. */
@Component
public class RunRoutes implements RouteEntrySupplier {

  @Override
  public List<RouteEntry> routes() {
    return List.of(RouteEntry.builder().route("runtime/run/:id").viewModel(RunDetail.class.getName()).build());
  }
}
