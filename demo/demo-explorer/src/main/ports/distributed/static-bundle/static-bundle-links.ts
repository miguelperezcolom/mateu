// Open the Help Center on the local file server.
import { Anchor, Text, ui, VerticalLayout } from "@mateu-io/server";

@ui("static-bundle")
export class StaticBundle {
  component() {
    return new VerticalLayout({ spacing: true, content: [
      new Text({ text: "Served by a 40-line Node file server standing in for a CDN — no Mateu, no Java behind it." }),
      new Anchor({ text: "Open the bundle ↗", url: "http://localhost:8643/", target: "_blank" }),
      new Anchor({ text: "Deep link: /contact ↗", url: "http://localhost:8643/contact", target: "_blank" }),
      new Anchor({ text: "Its manifest.json ↗", url: "http://localhost:8643/manifest.json", target: "_blank" }),
    ] });
  }
}
