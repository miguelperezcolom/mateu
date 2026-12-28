// The dates set the length of each bar and progress fills a percentage of it.
import { Gantt, ui } from "@mateu-io/server";

@ui("exhibition-tasks")
export class ExhibitionTasks {
  component() {
    return new Gantt({
      tasks: [
        { id: "t1", title: "Select the works", start: "2026-10-01", end: "2026-10-20", progress: 100 },
        { id: "t2", title: "Negotiate the loans", start: "2026-10-10", end: "2026-11-15", progress: 70 },
      ],
    });
  }
}
