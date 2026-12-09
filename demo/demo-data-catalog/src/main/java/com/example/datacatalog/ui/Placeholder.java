package com.example.datacatalog.ui;

import io.mateu.uidl.data.EmptyState;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** An area this demo does not build: a titled empty state. */
public abstract class Placeholder implements ComponentTreeSupplier {

  protected abstract String area();

  @Override
  public Component component(HttpRequest httpRequest) {
    return EmptyState.builder()
        .icon("🚧")
        .title(area())
        .description("Not part of this demo — see Data Extensions and Automations.")
        .build();
  }
}
