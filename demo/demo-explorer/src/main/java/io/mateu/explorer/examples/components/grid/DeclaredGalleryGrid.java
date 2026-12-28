package io.mateu.explorer.examples.components.grid;

import io.mateu.uidl.data.Grid;
import io.mateu.uidl.data.GridColumn;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;

/** Each column reads the matching key from every row. */
public class DeclaredGalleryGrid implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    List<Map<String, Object>> rows = List.of(
        Map.of("title", "Sunflowers", "room", "Room 12"),
        Map.of("title", "Water Lilies", "room", "Room 14"));
    return Grid.builder()
        .content(List.of(
            GridColumn.builder().id("title").label("Title").build(),
            GridColumn.builder().id("room").label("Room").build()))
        .page(new Page<>("", rows.size(), 0, rows.size(), rows))
        .build();
  }
}
