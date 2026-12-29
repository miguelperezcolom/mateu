package io.mateu.explorer.examples.components.dropzone;

import io.mateu.uidl.data.DropZone;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** This destination accepts rows of the artwork drag type. */
public class DeclaredLoanCrate implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return DropZone.builder()
        .accept("artwork").title("Crate 1").subtitle("Paris")
        .build();
  }
}
