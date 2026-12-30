# Build the last breadcrumb from the invoice number and guest.
from mateu_ui.core.route_registry import RouteEntry, RouteEntrySupplier
from mateu_ui.uidl import BreadcrumbsSupplier, TitleSupplier, read_only
from mateu_ui.uidl.components import Breadcrumb


@read_only
class InvoicePage(TitleSupplier, BreadcrumbsSupplier):
    id: str = ""
    guest: str = "Ada Lovelace"
    total: str = "€ 1,240"

    def title(self):
        return "Invoice " + self.id

    def breadcrumbs(self):
        return [
            Breadcrumb("Behaviour", "/behaviour/overview"),
            Breadcrumb("Breadcrumbs", "/behaviour/navigation/breadcrumb-trail"),
            Breadcrumb(f"Invoice {self.id} · {self.guest}", ""),
        ]


class InvoiceRoutes(RouteEntrySupplier):
    def routes(self):
        return [RouteEntry(route="x/behaviour/breadcrumbs/invoices/:id", view_model=f"{__name__}.InvoicePage")]
