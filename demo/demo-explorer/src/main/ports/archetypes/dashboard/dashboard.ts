// Drill into the visitor metric above the bar chart.
import { action, type ComponentProps, Dashboard, fluent, Message, MetricCard,
  panel, title, ui, type wire } from "@mateu-io/server";

const Chart = fluent<ComponentProps & Omit<wire.ChartDto, "type">>("Chart");

@ui("dashboard")
@title("Museum operations")
export class MuseumDashboard extends Dashboard {
  visitors = new MetricCard({
    title: "Visitors", value: "48,210", trend: "up", trendLabel: "+6% vs last month",
    timeframe: "This month", actionId: "drillIntoVisitors"
  });
  loans = new MetricCard({ title: "Active loans", value: "37", timeframe: "Today" });

  @panel("Visitors per museum", { subtitle: "Last 30 days", colSpan: 2 })
  perMuseum = new Chart({ chartType: "bar", chartData: {
    labels: ["The Met", "SMK", "Cleveland"],
    datasets: [{ label: "Visitors", data: [26400, 9800, 12010] }]
  } });

  @action()
  drillIntoVisitors() { return new Message("Drilling into visitors…"); }
}
