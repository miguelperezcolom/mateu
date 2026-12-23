package io.mateu.sample1.pages;

import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Status;
import io.mateu.uidl.annotations.StatusMapping;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.StatusType;

/** A read-only {@code @Status} field is its badge; the one that can be edited stays a select. */
@UI("/shipment-status")
@Title("Shipment S-1042")
public class ShipmentStatusPage {

  public enum State {
    OPEN,
    SHIPPED,
    LOST
  }

  String reference = "S-1042";

  @ReadOnly
  @Status(
      defaultStatus = StatusType.WARNING,
      mappings = {
        @StatusMapping(from = "SHIPPED", to = StatusType.SUCCESS),
        @StatusMapping(from = "LOST", to = StatusType.DANGER)
      })
  State state = State.SHIPPED;

  @Status(
      defaultStatus = StatusType.WARNING,
      mappings = {
        @StatusMapping(from = "SHIPPED", to = StatusType.SUCCESS),
        @StatusMapping(from = "LOST", to = StatusType.DANGER)
      })
  State next = State.LOST;
}
