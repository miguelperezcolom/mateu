// The floating actions apply to the next room.
import { Message, fab, title, ui } from "@mateu-io/server";

@ui("rooms")
@title("Rooms to clean")
export class RoomBoard {
  next = "214";

  @fab("vaadin:plus", "Report an incident", { order: 0 })
  reportIncident() { return Message.warning("Incident reported for room " + this.next); }

  @fab("vaadin:check", "Mark clean", { order: 1 })
  markClean() { return new Message("Room " + this.next + " marked clean"); }
}
