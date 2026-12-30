// Compare the three identity echo views on the demo service.
import { RemoteCatalogSupplier, MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("identity-across-remotes")
@title("Identity echo")
export class IdentityAcrossRemotes {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/id-forward", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/id-none", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/id-custom", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
      ],
    });
  }
}

export class IdentityAcrossRemotesRemotes extends RemoteCatalogSupplier {
  remotes() {
    return [
      { id: "id-forward", baseUrl: "http://localhost:8641/id-forward", timeoutMs: 300, identity: "forward-authorization" },
      { id: "id-none", baseUrl: "http://localhost:8641/id-none", timeoutMs: 300, identity: "none" },
      { id: "id-custom", baseUrl: "http://localhost:8641/id-custom", timeoutMs: 300, identity: "none" },
    ];
  }
}
