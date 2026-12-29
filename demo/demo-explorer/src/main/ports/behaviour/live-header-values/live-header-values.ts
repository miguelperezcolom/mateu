// Display the business date and arrivals in the front desk header.
import { app, button, LiveHeaderValues, Message, UICommand, ui } from "@mateu-io/server";

@ui("/live-header-values")
@app("Live header values demo", { liveUpdates: true })
export class LiveHeaderDemoApp {
  getApp() {
    const values = LiveHeaderValues.current();
    return {
      menu: [{ label: "Front desk", route: "/front-desk" }],
      headerValues: [
        { id: "businessDate", label: "Business date", value: values["businessDate"] ?? "2026-11-08" },
        { id: "arrivals", label: "Arrivals", value: values["arrivals"] ?? "12" },
      ],
    };
  }
}

@ui("/front-desk")
export class FrontDesk {
  @button("Close the day")
  closeTheDay() {
    const date = new Date(LiveHeaderValues.current()["businessDate"] ?? "2026-11-08");
    date.setUTCDate(date.getUTCDate() + 1);
    const next = date.toISOString().slice(0, 10);
    LiveHeaderValues.publish("businessDate", next);
    return Message.success("Day closed — the business date is now " + next);
  }
  @button("One more arrival")
  oneMoreArrival() {
    const count = Number(LiveHeaderValues.current()["arrivals"] ?? "12") + 1;
    LiveHeaderValues.publish("arrivals", String(count));
    return new Message("Arrival registered");
  }
  @button("Only in this browser")
  onlyInThisBrowser() {
    return new UICommand("UpdateHeaderValue", { id: "arrivals", value: "?? (only this browser)" });
  }
}
