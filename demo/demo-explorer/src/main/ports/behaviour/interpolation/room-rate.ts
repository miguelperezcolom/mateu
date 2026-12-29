// Read live field values in a section caption, field label and action.
import { Message, button, label, section, title, ui } from "@mateu-io/server";

@ui("room-rate")
@title("Room rate")
export class RoomRate {
  @section("Rate for ${state.guest || 'a guest'}") guest = "Ada";
  currency = "EUR";
  @section("Stay") @label("Price per night (${state.currency})") price = 120.0;
  nights = 3;

  @button("Charge ${state.nights} nights")
  charge() { return Message.success(`${this.guest} pays ${this.price * this.nights} ${this.currency}`); }
}
