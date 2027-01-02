// Each value in the series belongs to the label at the same position.
import { action, type ActionRequest, type ComponentProps, fluent, Message, type wire, ui } from "@mateu-io/server";

const Chart = fluent<ComponentProps & Omit<wire.ChartDto, "type">>("Chart");

@ui("weekly-visits")
export class WeeklyVisits {
  component() {
    return new Chart({
      chartType: "bar",
      actionId: "visits",
      chartData: {
        labels: ["Mon", "Tue", "Wed"],
        datasets: [{ label: "Visitors", data: [120, 165, 140] }],
      },
    });
  }

  // A bar was pressed: the chart says which one.
  @action() visits(request: ActionRequest) {
    const bar = request.parameters;
    return Message.success(`${bar["_label"]}: ${bar["_value"]} visitors`);
  }
}
