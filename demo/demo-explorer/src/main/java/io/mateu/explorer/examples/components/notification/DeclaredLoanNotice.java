package io.mateu.explorer.examples.components.notification;

import io.mateu.uidl.data.Notification;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The notification gives a short update about a loan. */
public class DeclaredLoanNotice implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return new Notification("Loan 42", "Approved");
  }
}
