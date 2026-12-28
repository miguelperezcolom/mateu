package io.mateu.explorer.examples.components.virtuallist;

import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.VirtualList;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** A virtual list takes a page of components. */
public class DeclaredGalleryList implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return VirtualList.builder()
        .page(new Page<Component>("", 2, 0, 2, List.of(new Text("Sunflowers"), new Text("Water Lilies"))))
        .style("height: 12rem;")
        .build();
  }
}
