// Use an assertive announcement only when speech must be interrupted.
import { Message, UICommand, button, title, ui } from "@mateu-io/server";

@ui("live-regions")
@title("Announcements")
export class Announcements {

  @button()
  announceSaved() { return UICommand.announce("Three records were archived"); }

  @button()
  announceUrgent() {
    return new UICommand("Announce", {
      text: "The connection to the payment service was lost", assertive: true
    });
  }

  @button()
  showAnError() { return Message.error("The export failed: the disk is full"); }
}
