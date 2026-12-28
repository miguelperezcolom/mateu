package io.mateu.explorer.examples.components.progress;

import io.mateu.uidl.data.ProgressBar;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The scale counts completed tasks out of three. */
public class DeclaredRoomTasks implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return ProgressBar.builder()
        .min(0).max(3).value(2)
        .text("2 of 3 tasks done")
        .build();
  }
}
