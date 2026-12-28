// One button navigates and another announces a change.
import { title, ui, button, UICommand } from "@mateu-io/server";

@ui("commands")
@title("Commands")
export class CommandsPanel {
  @button("navigateTo")
  navigate() { return UICommand.navigateTo("/behaviour/forms/rules"); }

  @button("Announce")
  announce() {
    return [UICommand.announce("Three new arrivals"),
      new UICommand("Announce", { text: "Room 214 is not ready", assertive: true })];
  }
}
