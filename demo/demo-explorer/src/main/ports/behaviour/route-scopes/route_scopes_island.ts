// Cycle through the eight planet routes declared in routes.yaml.
import { action, Button, HorizontalLayout, MicroFrontend, ui, VerticalLayout } from "@mateu-io/server";

@ui("route-scopes")
export class RouteScopesIsland {
  planetId = 1;

  component() {
    return new VerticalLayout({ content: [
      new HorizontalLayout({ spacing: true, content: [
        new Button({ label: "‹ Previous planet", actionId: "previous" }),
        new Button({ label: "Next planet ›", actionId: "next" }),
      ] }),
      new MicroFrontend({ baseUrl: "", route: "/x/behaviour/route-scopes/planets/" + this.planetId }),
    ] });
  }

  @action() previous() { this.planetId = this.planetId <= 1 ? 8 : this.planetId - 1; return this; }
  @action() next() { this.planetId = this.planetId >= 8 ? 1 : this.planetId + 1; return this; }
}
