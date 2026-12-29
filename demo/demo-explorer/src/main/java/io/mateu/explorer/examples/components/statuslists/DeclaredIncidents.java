package io.mateu.explorer.examples.components.statuslists;

import io.mateu.uidl.data.StatusItem;
import io.mateu.uidl.data.StatusList;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** The status colour distinguishes open incidents from work in progress. */
public class DeclaredIncidents implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return StatusList.builder()
        .items(List.of(
            StatusItem.builder().id("305").title("Room 305 — air conditioning")
                .description("Reported 08:40").status("Open").statusColor("error").build(),
            StatusItem.builder().id("118").title("Room 118 — leaking tap")
                .description("Plumber on the way").status("In progress").statusColor("warning").build()))
        .build();
  }
}
