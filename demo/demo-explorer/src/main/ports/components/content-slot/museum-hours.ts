// The fallback appears when the content service has no announcement.
import { contentSlot, title, ui } from "@mateu-io/server";

@ui("museum-hours")
@title("Opening hours")
export class MuseumHours {
  @contentSlot({ key: "museum.visit.hours", fallback: "Open until 18:00" }) hours = "";
}
