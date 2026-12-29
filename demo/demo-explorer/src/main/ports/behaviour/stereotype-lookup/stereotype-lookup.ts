// Search by guest name and keep only the guest id in the booking.
import { button, lookup, Message, title, ui } from "@mateu-io/server";

const guests: Record<string, string> = {
  g1: "Ada Lovelace", g2: "Alan Turing", g3: "Grace Hopper",
  g4: "Margaret Hamilton", g5: "Linus Torvalds",
};

@ui("stereotype-lookup")
@title("Booking")
export class BookingForm {
  @lookup() guestId = "g2";

  options() { return Object.entries(guests).map(([value, label]) => ({ value, label })); }
  label(_field: string, id: unknown) { return guests[String(id)] ?? null; }

  @button() book() { return new Message("Booking for guest id " + this.guestId); }
}
