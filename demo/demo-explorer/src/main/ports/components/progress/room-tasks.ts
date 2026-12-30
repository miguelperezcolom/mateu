// The scale counts completed tasks out of three.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const ProgressBar = fluent<ComponentProps & Omit<wire.ProgressBarDto, "type">>("ProgressBar");

@ui("room-tasks")
export class RoomTasks {
  component() {
    return new ProgressBar({
      min: 0, max: 3, value: 2,
      text: "2 of 3 tasks done",
    });
  }
}
