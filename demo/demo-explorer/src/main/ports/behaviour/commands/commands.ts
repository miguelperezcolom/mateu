// One button navigates and another announces a change.
import { title, ui, button, UICommand } from "@mateu-io/server";

@ui("commands")
@title("Commands")
export class CommandsPanel {
  windowTitle = "Renamed by an action";

  @button("Return a URI")
  goToValidation() { return UICommand.navigateTo("/behaviour/forms/validation"); }

  @button("Set window title")
  rename() { return UICommand.setWindowTitle(this.windowTitle); }

  @button("navigateTo")
  navigate() { return UICommand.navigateTo("/behaviour/forms/rules"); }

  @button("Announce")
  announce() {
    return [UICommand.announce("Three new arrivals"),
      new UICommand("Announce", { text: "Room 214 is not ready", assertive: true })];
  }
}
