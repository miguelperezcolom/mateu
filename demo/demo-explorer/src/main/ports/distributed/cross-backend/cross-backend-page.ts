// Embed the sales report from the Python service.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("cross-backend")
@title("Sales reports")
export class CrossBackend {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8644", route: "/reports/sales",
          consumedRoute: "" }),
      ],
    });
  }
}
