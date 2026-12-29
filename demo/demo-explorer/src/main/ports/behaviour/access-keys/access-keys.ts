// Expose menu and form actions through access keys.
import { app, menuItem, ui, title, button, Message } from "@mateu-io/server";

@ui("/check-in")
@title("Check-in")
export class CheckInPage {
  guest = "Ada Lovelace";
  @button() assignRoom() { return new Message("Room assigned"); }
  @button() printCard() { return new Message("Registration card printed"); }
}

@ui("/access-keys")
@app("Front desk", { variant: "MENU_ON_TOP", accessKeys: true })
export class FrontDeskApp {
  @menuItem({ label: "Check-in", view: CheckInPage })
  check_in(): void {}
}
