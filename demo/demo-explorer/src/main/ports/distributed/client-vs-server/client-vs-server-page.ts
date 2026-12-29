// Compare a browser request with fast, slow and offline server requests.
import { RemoteCatalogSupplier, MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("client-vs-server")
@title("Client resolution")
export class ClientVsServer {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-fast", route: "",
          consumedRoute: "_empty" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-fast", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-slow", route: "",
          consumedRoute: "_empty", resolve: "SERVER", timeoutMs: 300 }),
        new MicroFrontend({ baseUrl: "http://127.0.0.1:59999/remote-down", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
      ],
    });
  }
}

export class ClientVsServerRemotes extends RemoteCatalogSupplier {
  remotes() {
    return [
      { id: "mf-fast", baseUrl: "http://localhost:8641/mf-fast", timeoutMs: 300, identity: "none" },
      { id: "mf-slow", baseUrl: "http://localhost:8641/mf-slow", timeoutMs: 300, identity: "none" },
      { id: "remote-down", baseUrl: "http://127.0.0.1:59999/remote-down", timeoutMs: 300, identity: "none" },
    ];
  }
}
