// Keep the exhibition overview visible while opening the three panels.
import { action, type ComponentProps, fluent, Foldout, Message, panel, Text, title, ui, type wire } from "@mateu-io/server";

const Markdown = fluent<ComponentProps & Omit<wire.MarkdownDto, "type">>("Markdown");
const Chart = fluent<ComponentProps & Omit<wire.ChartDto, "type">>("Chart");

@ui("foldout")
@title("Impressions of light")
export class ExhibitionFoldout extends Foldout {
  overview = new Markdown({ markdown: "**Impressions of light**\nGalleries 5–6 · 12 Jan – 30 Apr 2027\n\n64 works · 11 lenders · curator: A. Lindqvist" });

  @panel("Works", { subtitle: "By lender" })
  works = new Chart({ chartType: "bar", chartData: {
    labels: ["Own collection", "SMK", "Musée d'Orsay", "Others"],
    datasets: [{ label: "Works", data: [31, 12, 9, 12] }]
  } });

  @panel("Budget", { open: false })
  budget = new Markdown({ markdown: "Spent **€182,000** of €240,000 (76%)." });

  @panel("Risks", { open: false })
  risks = new Markdown({ markdown: "- Courier strike in January\n- Gallery 6 humidity" });

  override panelSummary(name: string) {
    if (name === "budget") return new Text({ text: "76% spent" });
    if (name === "risks") return new Text({ text: "2 open" });
    return undefined;
  }
  override navigationHeader() {
    return { title: "Impressions of light", parentLabel: "Exhibitions", parentActionId: "toExhibitions",
      previousActionId: "previousExhibition", nextActionId: "nextExhibition" };
  }
  @action() toExhibitions() { return Message.info("Would go back to the exhibitions list"); }
  @action() previousExhibition() { return Message.info("Previous exhibition: Dutch drawings"); }
  @action() nextExhibition() { return Message.info("Next exhibition: Hokusai's Fuji"); }
}
