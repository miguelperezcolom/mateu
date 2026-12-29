// Add one or five euros to the running total.
import { action, Button, HorizontalLayout, Text, ui, VerticalLayout } from "@mateu-io/server";

@ui("fluent-handlers")
export class TipJar {
  tips = 0;
  component() {
    return new VerticalLayout({ content: [
      new Text({ text: "Tips today: ${state.tips} €" }),
      new HorizontalLayout({ spacing: true, content: [
        new Button({ label: "+1 €", actionId: "one" }),
        new Button({ label: "+5 €", actionId: "five" }),
      ] }),
    ] });
  }

  @action() one() { this.tips++; return this; }
  @action() five() { this.tips += 5; return this; }
}
