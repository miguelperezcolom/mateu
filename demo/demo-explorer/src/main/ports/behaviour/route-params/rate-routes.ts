// Both routes share the view and pin different channels.
import { readOnly, type RouteEntry, RouteEntrySupplier, title, typeName } from "@mateu-io/server";

@title("Rate quote")
@readOnly()
export class RateQuote {
  hotel = "";
  currency = "";
  nights = 0;
  channel = "";
}

export class RateRoutes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    const viewModel = typeName(RateQuote);
    const defaultParams = { currency: "EUR", nights: 1 };
    return [
      { route: "rates/web/:hotel", viewModel, defaultParams, fixedParams: { channel: "web" } },
      { route: "rates/agents/:hotel", viewModel, defaultParams, fixedParams: { channel: "travel agents" } },
    ];
  }
}
