// A disabled room stays visible alongside the available one.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const ResourceGrid = fluent<ComponentProps & Omit<wire.ResourceGridDto, "type">>("ResourceGrid");

@ui("available-rooms")
export class AvailableRooms {
  component() {
    return new ResourceGrid({
      columns: 2,
      items: [
        { id: "102", title: "Room 102", statusLabel: "Free" },
        { id: "103", title: "Room 103", statusLabel: "Booked", disabled: true },
      ],
    });
  }
}
