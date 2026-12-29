// Open the same route under two mounts.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("several-mounts")
@title("Welcome screens")
export class SeveralMounts {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "/yaml-mount", route: "/welcome",
          consumedRoute: "" }),
        new MicroFrontend({ baseUrl: "/fed", route: "/welcome",
          consumedRoute: "" }),
      ],
    });
  }
}
