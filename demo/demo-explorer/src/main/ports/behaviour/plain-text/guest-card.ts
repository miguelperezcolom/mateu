// Only the second copy of the preferences wraps.
import { title, ui, date, multiline, plainText } from "@mateu-io/server";

@ui("guest-card")
@title("Guest card")
@plainText()
export class GuestCard {
  name = "Ada Lovelace";
  @date() arrival = "2026-12-20";
  nights = 4;
  preferencesCut = "Quiet room away from the lift, extra pillows, sparkling water on arrival, late breakfast";
  @multiline() preferencesWrapped = this.preferencesCut;
}
