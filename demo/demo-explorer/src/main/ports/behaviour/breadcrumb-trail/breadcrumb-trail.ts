// Build the last breadcrumb from the invoice number and guest.
import { readOnly, RouteEntrySupplier, typeName } from "@mateu-io/server";

@readOnly()
export class InvoicePage {
  id = "";
  guest = "Ada Lovelace";
  total = "€ 1,240";

  title() { return "Invoice " + this.id; }

  breadcrumbs() {
    return [
      { text: "Behaviour", link: "/behaviour/overview" },
      { text: "Breadcrumbs", link: "/behaviour/navigation/breadcrumb-trail" },
      { text: `Invoice ${this.id} · ${this.guest}`, link: "" },
    ];
  }
}

export class InvoiceRoutes extends RouteEntrySupplier {
  routes() { return [{ route: "x/behaviour/breadcrumbs/invoices/:id", viewModel: typeName(InvoicePage) }]; }
}
