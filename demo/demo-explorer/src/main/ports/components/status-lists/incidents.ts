// The status colour distinguishes open incidents from work in progress.
import { StatusList, ui } from "@mateu-io/server";

@ui("incidents")
export class Incidents {
  component() {
    return new StatusList({
      items: [
        {
          id: "305", title: "Room 305 — air conditioning", description: "Reported 08:40",
          status: "Open", statusColor: "error",
        },
        {
          id: "118", title: "Room 118 — leaking tap", description: "Plumber on the way",
          status: "In progress", statusColor: "warning",
        },
      ],
    });
  }
}
