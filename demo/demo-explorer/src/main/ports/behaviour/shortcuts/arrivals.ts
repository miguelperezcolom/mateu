// Pick an arrival and use Ctrl+Alt+C to check in the selected guest.
import { action, type ActionRequest, button, listOf, Message, onRowSelected, readOnly, shortcut, title, ui } from "@mateu-io/server";

class Arrival {
  guest = "";
  room = "";
}

@ui("arrivals")
@title("Arrivals")
export class ArrivalsDesk {
  @readOnly() selected = "none";
  @listOf(Arrival) @readOnly() @onRowSelected("pick", "ctrl+shift")
  arrivals = [
    { guest: "Ada Lovelace", room: "214" },
    { guest: "Alan Turing", room: "118" },
    { guest: "Grace Hopper", room: "305" },
  ];

  @button("Check in") @shortcut("ctrl+alt+c")
  checkIn() { return new Message("Checked in " + this.selected); }

  @action()
  pick(request: ActionRequest) {
    const row = request.selectedRows?.[0] as Arrival | undefined;
    if (row) this.selected = row.guest;
    return this;
  }
}
