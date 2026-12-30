package io.mateu.explorer.examples.components.formeditor;

import io.mateu.uidl.data.FormEditor;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The editor starts with one text field for the borrowing museum. */
public class DeclaredLoanEditor implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return FormEditor.builder()
        .value("{\"name\":\"Loan\",\"fields\":[{\"id\":\"museum\",\"label\":\"Museum\",\"dataType\":\"string\"}]}")
        .build();
  }
}
