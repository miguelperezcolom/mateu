package io.mateu.explorer.examples.components.split;

import io.mateu.uidl.data.BulletedList;
import io.mateu.uidl.data.SplitLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/**
 * A side panel with a name: {@code masterWidth} is the width it starts with, and {@code masterLabel}
 * the button it folds behind where there is no room for the panel and the page.
 */
public class NamedSidePanel implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest httpRequest) {
    return SplitLayout.builder()
        .style("height: 14rem;")
        .masterWidth("16rem")
        .masterLabel("Rooms")
        .master(
            BulletedList.builder()
                .items(List.of("101 — Standard", "102 — Deluxe", "201 — Junior suite"))
                .build())
        .detail(new Text("Room 102 — Deluxe: 32 m², sea view, king bed."))
        .build();
  }
}
