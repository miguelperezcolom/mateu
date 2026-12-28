package io.mateu.explorer.examples.components.pickers;

import io.mateu.uidl.data.AddOn;
import io.mateu.uidl.data.AddOnPicker;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The picker updates the total as extras are selected. */
public class DeclaredVisitExtras implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return AddOnPicker.builder()
        .currency("€").totalLabel("Extras")
        .items(List.of(
            AddOn.builder().id("audio").title("Audio guide").price(5d).build(),
            AddOn.builder().id("book").title("Catalogue").price(18d).build()))
        .build();
  }
}
