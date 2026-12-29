// Use a date in the URL so the next day can be bookmarked.
import { button, readOnly, RouteEntrySupplier, typeName, UICommand } from "@mateu-io/server";

const path = "/x/behaviour/deep-links/days/";

export class DayPlan {
  @readOnly() date = "2026-12-20";
  @readOnly() arrivals = "2 arrivals";

  title() {
    this.arrivals = (new Date(this.date).getUTCDate() % 5 + 2) + " arrivals";
    return "Plan for " + this.date;
  }

  @button("‹ Previous day") previous() { return this.move(-1); }
  @button("Next day ›") next() { return this.move(1); }

  private move(days: number) {
    const date = new Date(this.date);
    date.setUTCDate(date.getUTCDate() + days);
    return UICommand.navigateTo(path + date.toISOString().slice(0, 10));
  }
}

export class DayRoutes extends RouteEntrySupplier {
  routes() { return [{ route: path.slice(1) + ":date", viewModel: typeName(DayPlan) }]; }
}
