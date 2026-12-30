package io.mateu.explorer.examples.components.landingblocks;

import io.mateu.uidl.data.Faq;
import io.mateu.uidl.data.FaqItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The first answer starts expanded. */
public class DeclaredVisitorQuestions implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Faq.builder()
        .items(List.of(new FaqItem("When do you open?", "At 10:00", true),
            new FaqItem("Is entry free?", "On Sundays", false)))
        .build();
  }
}
