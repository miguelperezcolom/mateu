// Open the federated console on the Explorer host.
import { Anchor, Text, ui, VerticalLayout } from "@mateu-io/server";

@ui("static-remote")
export class StaticRemote {
  component() {
    return new VerticalLayout({ spacing: true, content: [
      new Text({ text: "In the console, open Help Center: the browser reads the bundle's manifest.json and answers every load of the section from it — no request reaches any server but the file host." }),
      new Anchor({ text: "/fed/help/faq ↗", url: "/fed/help/faq", target: "_blank" }),
      new Anchor({ text: "/fed/help/contact ↗", url: "/fed/help/contact", target: "_blank" }),
    ] });
  }
}
