// Search for a customer or an order from the app palette.
import { app, readOnly, title, ui } from "@mateu-io/server";

@ui("/customers") @title("Customers") @readOnly()
export class Customers { hint = "Press Ctrl+K (⌘K on a Mac) and type 'acme' or 'order'."; }

@ui("/orders") @title("Orders") @readOnly()
export class Orders { hint = "You arrived here from the palette (or the menu)."; }

@ui("/global-search")
@app("Global search demo")
export class GlobalSearchDemoApp {
  getApp() {
    return {
      menu: [{ label: "Customers", route: "/customers" }, { label: "Orders", route: "/orders" }],
    };
  }
  globalSearch(searchText = "") {
    const hits = [
      { label: "Acme Corp", description: "Customer since 2019", route: "/customers", group: "Customers" },
      { label: "Globex", description: "Customer since 2022", route: "/customers", group: "Customers" },
      { label: "Order 1042", description: "Acme Corp — 3 items", route: "/orders", group: "Orders" },
      { label: "Order 1043", description: "Globex — 1 item", route: "/orders", group: "Orders" },
    ];
    return hits.filter(r => (r.label + " " + r.description).toLowerCase().includes(searchText.toLowerCase()));
  }
}
