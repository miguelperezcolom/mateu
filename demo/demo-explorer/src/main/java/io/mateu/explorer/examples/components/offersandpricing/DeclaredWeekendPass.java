package io.mateu.explorer.examples.components.offersandpricing;

import io.mateu.uidl.data.OfferCard;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** An offer can display a price without a purchase action. */
public class DeclaredWeekendPass implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return OfferCard.builder()
        .title("Weekend pass")
        .subtitle("Two museums")
        .priceLabel("€ 24")
        .build();
  }
}
