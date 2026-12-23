package io.mateu.sample1.app.journeys;

import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.EmbeddedView;

/** A page whose button opens its order's lines in a dialog (tests/journeys/child-lists.spec.ts). */
@UI("/j/order-panel")
@Title("Journey order panel")
public class JOrderPanel {

  @ReadOnly public String order = "O-1";

  @Button
  public Object showLines() {
    return Dialog.builder()
        .headerTitle("Lines of the order")
        .content(new EmbeddedView(new JLinesCrud(order)))
        .build();
  }
}
