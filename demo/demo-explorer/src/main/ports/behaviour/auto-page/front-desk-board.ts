// Two metrics and a panel make a dashboard.
import { action, Message, MetricCard, panel, Text, title, ui } from "@mateu-io/server";

@ui("front-desk-board")
@title("Front desk board")
export class FrontDeskBoard {
  arrivals = new MetricCard({ title: "Arrivals", value: "12", trend: "up",
    timeframe: "today", actionId: "openArrivals" });
  departures = new MetricCard({ title: "Departures", value: "9", timeframe: "today" });
  @panel("Notes") notes = new Text({ text: "Two VIPs arriving at noon." });

  @action()
  openArrivals() { return new Message("Drilling into today's 12 arrivals"); }
}
