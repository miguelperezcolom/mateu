package io.mateu.explorer.examples.components.map;

import io.mateu.uidl.data.Map;
import io.mateu.uidl.data.MapMarker;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The two markers use latitude and longitude in degrees. */
public class DeclaredParisMuseums implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Map.builder()
        .style("height: 22rem;")
        .markers(List.of(
            new MapMarker("louvre", 48.8606, 2.3376, "Louvre", null, null),
            new MapMarker("orsay", 48.8600, 2.3266, "Musée d'Orsay", null, null)))
        .build();
  }
}
