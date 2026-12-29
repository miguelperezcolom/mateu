package io.mateu.explorer.examples.components.planningboard;

import io.mateu.uidl.data.PlanningBlock;
import io.mateu.uidl.data.PlanningBoard;
import io.mateu.uidl.data.PlanningResource;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.time.LocalDate;
import java.util.List;

/** The booking names its room by resource id. */
public class DeclaredRoomPlan implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return PlanningBoard.builder()
        .from(LocalDate.of(2026, 11, 1)).to(LocalDate.of(2026, 11, 7))
        .resources(List.of(new PlanningResource("102", "Room 102", "Deluxe")))
        .blocks(List.of(PlanningBlock.builder().id("b1").resourceId("102").label("Ada")
            .start(LocalDate.of(2026, 11, 2)).end(LocalDate.of(2026, 11, 4)).build()))
        .build();
  }
}
