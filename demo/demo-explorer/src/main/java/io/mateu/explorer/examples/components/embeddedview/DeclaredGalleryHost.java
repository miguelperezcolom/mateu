package io.mateu.explorer.examples.components.embeddedview;

import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The embedded form keeps its own guest field. */
public class DeclaredGalleryHost implements ComponentTreeSupplier {

  public static class Guest {
    public String name = "Ada";
  }

  @Override
  public Component component(HttpRequest request) {
    return new EmbeddedView(new Guest());
  }
}
