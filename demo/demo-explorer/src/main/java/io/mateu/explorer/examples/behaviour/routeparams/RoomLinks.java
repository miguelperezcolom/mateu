package io.mateu.explorer.examples.behaviour.routeparams;

import io.mateu.explorer.examples.behaviour.shellvariants.AppPreview;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Explorer plumbing: a link to {@link RoomPage} with two ids, and one of them framed. */
public class RoomLinks implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest httpRequest) {
    return VerticalLayout.builder()
        .content(
            List.of(
                RateLinks.link("/x/behaviour/route-params/rooms/305"),
                RateLinks.link("/x/behaviour/route-params/rooms/412"),
                AppPreview.frame("/x/behaviour/route-params/rooms/305", "14rem")))
        .build();
  }
}
