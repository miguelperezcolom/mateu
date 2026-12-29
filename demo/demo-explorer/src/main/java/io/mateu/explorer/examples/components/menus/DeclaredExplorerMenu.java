package io.mateu.explorer.examples.components.menus;

import io.mateu.uidl.fluent.MenuBar;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;

/** The menu links to two visualisation entries in the Explorer. */
public class DeclaredExplorerMenu implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return MenuBar.builder()
        .option(RouteLink.builder().label("Calendar").route("/components/visualisation/calendar").build())
        .option(RouteLink.builder().label("Gantt").route("/components/visualisation/gantt").build())
        .build();
  }
}
