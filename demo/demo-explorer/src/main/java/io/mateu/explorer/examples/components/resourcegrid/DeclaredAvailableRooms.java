package io.mateu.explorer.examples.components.resourcegrid;

import io.mateu.uidl.data.ResourceGrid;
import io.mateu.uidl.data.ResourceItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** A disabled room stays visible alongside the available one. */
public class DeclaredAvailableRooms implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return ResourceGrid.builder()
        .columns(2)
        .items(List.of(
            ResourceItem.builder().id("102").title("Room 102").statusLabel("Free").build(),
            ResourceItem.builder().id("103").title("Room 103").statusLabel("Booked").disabled(true).build()))
        .build();
  }
}
