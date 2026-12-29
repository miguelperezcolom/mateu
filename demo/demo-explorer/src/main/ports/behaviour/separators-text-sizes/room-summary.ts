// Use a heading, a small caption and a separator before the minibar.
import { separatorBefore, textField, title, ui } from "@mateu-io/server";

@ui("room-summary")
@title("Room 214")
export class RoomSummary {
  @textField({ container: "h3", size: "xl" }) headline = "Sea-view double";
  @textField({ size: "xs", noMargins: true }) caption = "Last cleaned today at 11:20";
  guest = "Ada Lovelace";
  nights = "4";
  @separatorBefore() minibar = "Restocked";
  housekeeping = "Turndown at 19:00";
}
