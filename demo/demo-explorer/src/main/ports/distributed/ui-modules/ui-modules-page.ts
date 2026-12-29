// Embed the helpdesk module mounted by the Java service.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("ui-modules")
@title("Helpdesk module")
export class HelpdeskModule {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/helpdesk", route: "",
          consumedRoute: "_empty" }),
      ],
    });
  }
}
