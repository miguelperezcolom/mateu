package io.mateu.explorer.examples.components.headers;

import io.mateu.uidl.data.HeroSection;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The overline dates the offer and the subtitle explains when it applies. */
public class DeclaredWinterOffer implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return HeroSection.builder()
        .overline("Winter 2026")
        .title("Stay three nights, pay two")
        .subtitle("Every weekend from December to February")
        .centered(true)
        .build();
  }
}
