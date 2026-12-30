// Open the contact tab first.
import { tab, title, ui } from "@mateu-io/server";

@ui("guest-profile")
@title("Guest profile")
export class GuestProfileTabs {
  @tab("Identity") name = "Ada Lovelace";
  @tab("Identity") nationality = "British";
  @tab("Contact", { open: true }) email = "ada@example.com";
  @tab("Contact", { open: true }) phone = "+44 20 0000 0000";
  @tab("Preferences") pillow = "Feather";
}
