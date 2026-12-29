// Render an explicit missing-room page with a way back.
import { NotFound, ui } from "@mateu-io/server";

@ui("not-found")
export class MissingPagePreview {
  component() {
    return new NotFound({
      title: "Room not found", message: "No such room.",
      backLabel: "Rooms", backRoute: "/x/behaviour/row-route",
    });
  }
}
