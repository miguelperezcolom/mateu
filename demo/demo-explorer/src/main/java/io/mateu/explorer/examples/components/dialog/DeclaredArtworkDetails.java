package io.mateu.explorer.examples.components.dialog;

import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Text;

/** The toolbar action opens a dialog with its own close button. */
@Title("Collection")
public class DeclaredArtworkDetails {

  @Toolbar
  public Dialog showDetails() {
    return Dialog.builder()
        .headerTitle("The Starry Night")
        .content(new Text("Vincent van Gogh, June 1889."))
        .closeButtonOnHeader(true)
        .build();
  }
}
