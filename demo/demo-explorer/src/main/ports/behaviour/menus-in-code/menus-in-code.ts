// Compute the Hotels menu and bind each hotel code to the same record page.
import { app, readOnly, RouteEntrySupplier, typeName, ui } from "@mateu-io/server";

const hotels = ["Palma", "Ibiza", "Lisbon"];

@ui("/menus-in-code")
@app("Hotel chain", { variant: "MENU_ON_LEFT" })
export class HotelChainApp {
  menu() {
    const submenus = hotels.map(label => ({ label, route: "/hotels/" + label.toLowerCase() }));
    return [{ label: "Hotels (" + hotels.length + ")", route: "/hotels", submenus }];
  }
}

@readOnly()
export class HotelPage {
  code = "";
  rooms = "120";
}

export class HotelRoutes extends RouteEntrySupplier {
  routes() { return [{ route: "menus-in-code/hotels/:code", viewModel: typeName(HotelPage) }]; }
}
