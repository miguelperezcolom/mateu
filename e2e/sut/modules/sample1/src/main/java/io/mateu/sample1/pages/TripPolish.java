package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import jakarta.inject.Named;
import java.util.List;

/**
 * A record bound by the routes registry with a crud in a tab
 * (e2e/tests/journeys/record-polish.spec.ts).
 */
@Title("Trip")
public class TripPolish {

  @Hidden String id; // from the route

  @ReadOnly String customer = "Ada Moreno";

  @Subresource(load = Subresource.Load.EAGER)
  DeparturesPolish departures;

  @Named
  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(RouteEntry.of("polish/trips/:id", TripPolish.class.getName()));
    }
  }
}
