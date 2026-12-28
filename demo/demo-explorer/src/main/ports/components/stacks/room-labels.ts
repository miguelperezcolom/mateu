// Spacing separates the two labels in a row.
import { HorizontalLayout, Text, ui } from "@mateu-io/server";

@ui("room-labels")
export class RoomLabels {
  component() {
    return new HorizontalLayout({
      spacing: true,
      content: [new Text({ text: "Room 12" }), new Text({ text: "Sunflowers" })],
    });
  }
}
