// Tab to the button after following the skip link.
import { Message, button, title, ui } from "@mateu-io/server";

@ui("skip-link")
@title("Skip the menu")
export class Landmarks {

  @button()
  iAmInTheContent() { return new Message("You reached the content"); }
}
