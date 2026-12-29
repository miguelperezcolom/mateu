// Open the federated console on the Explorer host.
import { Anchor, Text, ui, VerticalLayout } from "@mateu-io/server";

@ui("remote-menu")
export class RemoteMenuLinks {
  component() {
    return new VerticalLayout({ spacing: true, content: [
      new Anchor({ text: "Open the federated console — /fed ↗", url: "/fed", target: "_blank" }),
      new Text({ text: "Deep links into remote screens (the URL stays on this shell)" }),
      new Anchor({ text: "/fed/inventory/stock (Java remote) ↗", url: "/fed/inventory/stock", target: "_blank" }),
      new Anchor({ text: "/fed/orders/order/o-2 (YAML remote, with a path param) ↗", url: "/fed/orders/order/o-2", target: "_blank" }),
      new Anchor({ text: "/fed/help/faq (static bundle) ↗", url: "/fed/help/faq", target: "_blank" }),
    ] });
  }
}
