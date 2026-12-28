// A relative route loads another page from this Explorer.
import { MicroFrontend, ui } from "@mateu-io/server";

@ui("exhibition-view")
export class ExhibitionView {
  component() {
    return new MicroFrontend({
      baseUrl: "", route: "/x/components/micro-frontend/exhibition",
    });
  }
}
