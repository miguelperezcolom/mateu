package io.mateu.explorer.examples.components.partial;

import io.mateu.uidl.data.Partial;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The shared page includes the opening hours by file name. */
public class DeclaredHours implements ComponentTreeSupplier {
  @Override
  public Component component(HttpRequest request) {
    return new Partial("explorer/components/partial/hours-page.yaml");
  }
}
