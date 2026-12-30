// Load the Explorer demo from the same origin.
import { MicroFrontend, ui } from "@mateu-io/server";

@ui("skeleton-loading")
export class SkeletonIsland {
  component() {
    return new MicroFrontend({
      baseUrl: "", route: "/x/behaviour/skeleton-loading/slow",
    });
  }
}
