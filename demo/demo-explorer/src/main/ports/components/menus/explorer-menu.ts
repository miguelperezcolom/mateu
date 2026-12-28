// The menu links to two visualisation entries in the Explorer.
import { MenuBar, ui } from "@mateu-io/server";

@ui("explorer-menu")
export class ExplorerMenu {
  component() {
    return new MenuBar({
      options: [
        { label: "Calendar", path: "/components/visualisation/calendar" },
        { label: "Gantt", path: "/components/visualisation/gantt" },
      ],
    });
  }
}
