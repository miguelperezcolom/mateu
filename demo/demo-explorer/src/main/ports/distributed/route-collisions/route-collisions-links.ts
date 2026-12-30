// Open the federated console on the Explorer host.
import { Anchor, Text, ui, VerticalLayout } from "@mateu-io/server";

@ui("route-collisions")
export class RouteCollisions {
  component() {
    return new VerticalLayout({ spacing: true, content: [
      new Text({ text: "Open the console with the browser's developer tools open, and look for the warning about the route 'about'." }),
      new Anchor({ text: "Open the federated console — /fed ↗", url: "/fed", target: "_blank" }),
    ] });
  }
}
