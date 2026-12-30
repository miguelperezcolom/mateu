// Compare content alone, compact actions and the page header.
import { RemoteCatalogSupplier, MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("embedded-chrome")
@title("Page headers")
export class EmbeddedChromes {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-page", route: "",
          consumedRoute: "_empty", resolve: "SERVER", chrome: "NONE" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-page", route: "",
          consumedRoute: "_empty", resolve: "SERVER", chrome: "COMPACT" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-page", route: "",
          consumedRoute: "_empty", resolve: "SERVER", chrome: "PAGE" }),
      ],
    });
  }
}

export class EmbeddedChromesRemotes extends RemoteCatalogSupplier {
  remotes() {
    return [
      { id: "mf-page", baseUrl: "http://localhost:8641/mf-page", timeoutMs: 300, identity: "none" },
    ];
  }
}
