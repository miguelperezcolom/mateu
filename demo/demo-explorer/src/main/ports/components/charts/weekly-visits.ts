// Each value in the series belongs to the label at the same position.
import { type ComponentProps, fluent, type wire, ui } from "@mateu-io/server";

const Chart = fluent<ComponentProps & Omit<wire.ChartDto, "type">>("Chart");

@ui("weekly-visits")
export class WeeklyVisits {
  component() {
    return new Chart({
      chartType: "bar",
      chartData: {
        labels: ["Mon", "Tue", "Wed"],
        datasets: [{ label: "Visitors", data: [120, 165, 140] }],
      },
    });
  }
}
