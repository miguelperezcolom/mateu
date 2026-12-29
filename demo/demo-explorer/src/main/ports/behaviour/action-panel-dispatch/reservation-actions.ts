// Pass a different parameter to the same action for each menu item.
import { action, ActionPanel, type ActionRequest, Message, title, ui } from "@mateu-io/server";

@ui("reservation-actions")
@title("Reservation ABC123")
export class ReservationActions {
  component() {
    return new ActionPanel({
      label: "I want to…", shortcut: "ctrl+i",
      categories: [
        { title: "Stay", actions: [
          { label: "Change dates", actionId: "act", parameters: { what: "change dates" } },
          { label: "Upgrade room", actionId: "act", parameters: { what: "upgrade the room" }, populated: true },
        ] },
        { title: "Billing", actions: [
          { label: "Open folios", actionId: "act", parameters: { what: "open the folios" }, count: 3 },
        ] },
      ],
    });
  }
  @action()
  act(request: ActionRequest) {
    return new Message("You chose to " + request.parameters["what"]);
  }
}
