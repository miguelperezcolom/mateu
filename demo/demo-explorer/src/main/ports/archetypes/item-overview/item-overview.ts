// The painting stays visible while the visitor switches tabs.
import { type ComponentProps, fluent, ItemOverview, panel, title, ui, type wire } from "@mateu-io/server";

const Markdown = fluent<{ markdown: string }>("Markdown");
const Chart = fluent<ComponentProps & Omit<wire.ChartDto, "type">>("Chart");

@ui("item-overview")
@title("Water Lilies")
export class ArtworkOverview extends ItemOverview {
  keyInfo = new Markdown({ markdown: `### Water Lilies
- **Artist:** Claude Monet
- **Date:** 1906
- **Medium:** Oil on canvas
- **Size:** 89.9 × 94.1 cm
- **Location:** On loan to SMK` });

  @panel("Description") description = new Markdown({
    markdown: "One of some 250 paintings of the lily pond at Giverny. The horizon has gone: only water, reflected sky and the flowers remain.",
  });
  @panel("Visitors") visitors = new Chart({
    chartType: "line",
    chartData: {
      labels: ["Jun", "Jul", "Aug", "Sep", "Oct"],
      datasets: [{ label: "Visitors (k)", data: [31, 42, 47, 29, 24] }],
    },
  });
  @panel("Provenance") provenance = new Markdown({ markdown: `| Year | Owner |
|---|---|
| 1906 | The artist |
| 1926 | Durand-Ruel, Paris |
| 1955 | Acquired by the museum |` });
}
