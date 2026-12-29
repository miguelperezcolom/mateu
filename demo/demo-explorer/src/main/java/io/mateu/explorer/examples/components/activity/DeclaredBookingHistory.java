package io.mateu.explorer.examples.components.activity;

import io.mateu.uidl.data.Timeline;
import io.mateu.uidl.data.TimelineItem;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;

/** Each event has a stable id and a timestamp. */
public class DeclaredBookingHistory implements ComponentTreeSupplier {

  @Override
  public Component component(HttpRequest request) {
    return Timeline.builder()
        .items(List.of(
            TimelineItem.builder().id("1").title("Booked").timestamp("08:40").build(),
            TimelineItem.builder().id("2").title("Deposit paid").timestamp("09:10").build()))
        .build();
  }
}
