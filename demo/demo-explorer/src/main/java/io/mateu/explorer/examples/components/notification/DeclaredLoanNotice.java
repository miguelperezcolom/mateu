package io.mateu.explorer.examples.components.notification;

import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Notification;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The loan status stays visible after the notification disappears. */
public class DeclaredLoanNotice implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return HorizontalLayout.builder()
        .spacing(true)
        .content(List.of(new Text("Loan 42 · Approved"), new Notification("Loan 42", "Approved")))
        .build();
  }
}
