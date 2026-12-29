// Show the public echo outside the federated menu.
import { MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("credential-scope")
@title("Public echo")
export class CredentialScope {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/id-none", route: "",
          consumedRoute: "_empty" }),
      ],
    });
  }
}
