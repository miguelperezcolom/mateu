// Keep the stock page open while the inventory service restarts.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("version-skew")
@title("Stock monitor")
export class VersionSkew {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/inventory", route: "/stock",
          consumedRoute: "" }),
      ],
    });
  }
}
