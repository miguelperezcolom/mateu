package io.mateu.explorer.examples.components.foldoutlayout;

import io.mateu.uidl.data.FoldoutLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The overview stays in view under the loan title. */
public class DeclaredLoanSummary implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return FoldoutLayout.builder()
        .headerTitle("Loan 42")
        .overview(new Text("On loan to Paris"))
        .build();
  }
}
