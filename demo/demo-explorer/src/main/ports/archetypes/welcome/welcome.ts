// The two calls to action lead the museum landing page.
import { action, Button, fluent, Message, panel, ui, Welcome } from "@mateu-io/server";

const Markdown = fluent<{ markdown: string }>("Markdown");

@ui("welcome")
export class MuseumWelcome extends Welcome {
  visit = new Button({ label: "Plan your visit", actionId: "planVisit", buttonStyle: "primary" });
  collection = new Button({ label: "Browse the collection", actionId: "browse" });

  @panel("Open today") hours = new Markdown({ markdown: "10:00 – 18:00 · late opening on Fridays until 21:00" });
  @panel("On view") onView = new Markdown({ markdown: "**Impressions of light** — 64 paintings, until 12 January" });
  @panel("Members") members = new Markdown({ markdown: "Free entry, previews and 10% in the shop." });

  override heroTitle() { return "Welcome to the City Museum"; }
  override heroSubtitle() { return "Five thousand years of art, three floors, one afternoon"; }

  @action() planVisit() { return Message.success("Your visit planner would open here."); }
  @action() browse() { return new Message("The collection would open here."); }
}
