// Load the Explorer demo from the same origin.
import { MicroFrontend, ui } from "@mateu-io/server";

@ui("session-expiry")
export class SessionExpiryIsland {
  component() {
    return new MicroFrontend({
      baseUrl: "/apps/session-expiry", route: "", consumedRoute: "_empty",
    });
  }
}
