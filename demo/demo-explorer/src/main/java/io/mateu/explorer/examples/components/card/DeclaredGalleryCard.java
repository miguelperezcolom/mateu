package io.mateu.explorer.examples.components.card;

import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The content slot holds the work on display. */
public class DeclaredGalleryCard implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Card.builder()
        .content(new Text("Sunflowers — Room 12"))
        .build();
  }
}
