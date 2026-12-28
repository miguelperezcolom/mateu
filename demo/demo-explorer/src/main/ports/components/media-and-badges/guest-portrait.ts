// The avatar appears in the page header.
import { Avatar, pageAvatar, title, ui } from "@mateu-io/server";

@ui("guest-portrait")
@title("Guest")
export class GuestPortrait {
  @pageAvatar() avatar = new Avatar({ name: "Ada Lovelace" });
  room = "102";
}
