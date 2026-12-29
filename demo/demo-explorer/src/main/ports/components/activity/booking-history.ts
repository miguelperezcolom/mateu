// Each event has a stable id and a timestamp.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const Timeline = fluent<ComponentProps & Omit<wire.TimelineDto, "type">>("Timeline");

@ui("booking-history")
export class BookingHistory {
  component() {
    return new Timeline({
      items: [
        { id: "1", title: "Booked", timestamp: "08:40" },
        { id: "2", title: "Deposit paid", timestamp: "09:10" },
      ],
    });
  }
}
