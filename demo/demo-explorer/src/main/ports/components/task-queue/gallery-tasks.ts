// The selected task belongs to the Today group.
import { TaskQueue, ui } from "@mateu-io/server";

@ui("gallery-tasks")
export class GalleryTasks {
  component() {
    return new TaskQueue({
      groups: [{
        label: "Today",
        items: [
          { id: "1", title: "Frame the print", selected: true },
          { id: "2", title: "Check lighting" },
        ],
      }],
    });
  }
}
