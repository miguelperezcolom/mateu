// Compare the uncached, per-user and shared counters.
import { RemoteCatalogSupplier, MicroFrontend, title, ui, VerticalLayout } from "@mateu-io/server";

@ui("fragment-cache")
@title("Cache policies")
export class FragmentCaches {
  component() {
    return new VerticalLayout({
      spacing: true,
      content: [
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-uncached", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-cached-user", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
        new MicroFrontend({ baseUrl: "http://localhost:8641/mf-cached-shared", route: "",
          consumedRoute: "_empty", resolve: "SERVER" }),
      ],
    });
  }
}

export class FragmentCachesRemotes extends RemoteCatalogSupplier {
  remotes() {
    return [
      { id: "mf-uncached", baseUrl: "http://localhost:8641/mf-uncached", timeoutMs: 300, identity: "none" },
      { id: "mf-cached-user", baseUrl: "http://localhost:8641/mf-cached-user", timeoutMs: 300, identity: "none" },
      { id: "mf-cached-shared", baseUrl: "http://localhost:8641/mf-cached-shared", timeoutMs: 300, identity: "none" },
    ];
  }
}
