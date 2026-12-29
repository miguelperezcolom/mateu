package io.mateu.explorer.examples.components.actionpanel;

import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The panel groups actions for a single loan. */
public class DeclaredLoanActions implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return ActionPanel.builder()
        .label("Loan actions")
        .categories(List.of(new ActionPanelCategory("Loans",
            List.of(new ActionPanelItem("Check status", "checkStatus")))))
        .build();
  }

  public io.mateu.uidl.data.Message checkStatus() {
    return new io.mateu.uidl.data.Message("Approved");
  }
}
