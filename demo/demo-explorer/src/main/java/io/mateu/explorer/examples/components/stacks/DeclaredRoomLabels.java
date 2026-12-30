package io.mateu.explorer.examples.components.stacks;

import io.mateu.uidl.data.HorizontalLayout;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Spacing separates the two labels in a row. */
public class DeclaredRoomLabels implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return HorizontalLayout.builder()
        .spacing(true)
        .content(List.of(new Text("Room 12"), new Text("Sunflowers")))
        .build();
  }
}
