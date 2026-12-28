package io.mateu.explorer.examples.components.splitandmasterdetail;

import io.mateu.uidl.data.SplitLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The work appears beside its gallery. */
public class DeclaredGallerySplit implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return SplitLayout.builder()
        .master(new Text("Gallery 1"))
        .detail(new Text("Sunflowers"))
        .build();
  }
}
