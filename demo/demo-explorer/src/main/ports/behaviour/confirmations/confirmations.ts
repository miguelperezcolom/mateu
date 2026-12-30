// Only release the room after explicit confirmation.
import { Message, actionOptions, button, title, ui } from "@mateu-io/server";

@ui("confirmations")
@title("Room 214")
export class RoomRelease {
  guest = "Ada Lovelace";

  @button("Release room")
  @actionOptions({
    confirmationRequired: true, confirmationTitle: "Release room 214?",
    confirmationMessage: "Ada Lovelace's booking loses the room. This cannot be undone.",
    confirmationText: "Release it", confirmationDenialText: "Keep it"
  })
  release() { return Message.warning("Room 214 released"); }
}
