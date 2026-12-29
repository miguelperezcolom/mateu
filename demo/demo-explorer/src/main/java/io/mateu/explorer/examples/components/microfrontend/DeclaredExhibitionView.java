package io.mateu.explorer.examples.components.microfrontend;

import io.mateu.uidl.data.MicroFrontend;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** A relative route loads another page from this Explorer. */
public class DeclaredExhibitionView implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return MicroFrontend.builder()
        .baseUrl("").route("/x/components/micro-frontend/exhibition")
        .build();
  }
}
