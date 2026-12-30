// Compare a maximizable drawer, a collapsible bottom drawer and modeless notes.
import { Drawer, Text, button, title, ui } from "@mateu-io/server";

@ui("drawers")
@title("Drawers")
export class DrawersDemo {
  note = "";

  @button("General drawer")
  generalDrawer() {
    return new Drawer({ headerTitle: "Order ORD-1003", subtitle: "Margaret Hamilton · Madrid", size: "m", maximizable: true,
      content: new Text({ text: "Status: Open · 9 items · 99.50 € · Placed on 2026-09-23" }) });
  }

  @button("Bottom drawer")
  bottomDrawer() {
    return new Drawer({ headerTitle: "Activity log", position: "bottom", collapsible: true,
      content: new Text({ text: "09:12 Order created · 09:40 Paid · 11:05 Picked" }) });
  }

  @button("Modeless drawer")
  modelessDrawer() {
    return new Drawer({ headerTitle: "Side notes", size: "s", modeless: true,
      content: new Text({ text: "No backdrop: you can keep typing in the page behind." }) });
  }
}
