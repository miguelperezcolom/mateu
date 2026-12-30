// Load the inventory page that imports its own custom element.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("remote-element-imports")
@title("Remote element")
export class RemoteElement {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/inventory", route: "/element",
          consumedRoute: "" }),
      ],
    });
  }
}
