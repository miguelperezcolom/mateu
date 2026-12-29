package io.mateu.explorer.examples.components.drawer;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.Text;

/** The toolbar action opens a drawer. */
@Title("Collection")
public class DeclaredArtworkDrawer {

  @Toolbar
  public Drawer showDetails() {
    return Drawer.builder()
        .headerTitle("The Starry Night")
        .content(new Text("Vincent van Gogh, June 1889."))
        .build();
  }
}
