// Saving clears the navigation warning.
import { title, ui, button, confirmOnNavigationIfDirty, UICommand } from "@mateu-io/server";

@ui("profile")
@title("Profile")
@confirmOnNavigationIfDirty()
export class ProfileEditor {
  name = "Ada Lovelace";
  email = "ada@example.com";

  @button() save() { return UICommand.markAsClean(); }
  @button() markDirty() { return UICommand.markAsDirty(); }
}
