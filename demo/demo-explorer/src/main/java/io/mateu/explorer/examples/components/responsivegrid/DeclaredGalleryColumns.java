package io.mateu.explorer.examples.components.responsivegrid;

import io.mateu.uidl.annotations.SizeMode;
import io.mateu.uidl.data.GridTrack;
import io.mateu.uidl.data.ResponsiveGrid;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Two flexible tracks share the available space. */
public class DeclaredGalleryColumns implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return ResponsiveGrid.builder()
        .columns(List.of(new GridTrack(SizeMode.fill, null), new GridTrack(SizeMode.fill, null)))
        .gap("1rem")
        .content(List.of(new Text("Paintings"), new Text("Sculpture")))
        .build();
  }
}
