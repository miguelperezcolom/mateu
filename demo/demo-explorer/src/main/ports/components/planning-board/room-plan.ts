// The booking names its room by resource id.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const PlanningBoard = fluent<ComponentProps & Omit<wire.PlanningBoardDto, "type">>("PlanningBoard");

@ui("room-plan")
export class RoomPlan {
  component() {
    return new PlanningBoard({
      from: "2026-11-01", to: "2026-11-07",
      resources: [{ id: "102", label: "Room 102", group: "Deluxe" }],
      blocks: [{
        id: "b1", resourceId: "102", label: "Ada",
        start: "2026-11-02", end: "2026-11-04",
      }],
    });
  }
}
