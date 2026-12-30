package io.mateu.explorer.examples.components.element;

import io.mateu.uidl.data.Element;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** A standard HTML tag displays plain text. */
public class DeclaredOpeningHours implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Element.builder()
        .name("strong")
        .content("Open until 18:00")
        .build();
  }
}
