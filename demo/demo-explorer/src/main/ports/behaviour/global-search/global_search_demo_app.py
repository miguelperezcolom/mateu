# Search for a customer or an order from the app palette.
from mateu_ui.uidl import app, menu_item, read_only, title, ui, GlobalSearchResult, GlobalSearchSupplier


@ui("/customers")
@title("Customers")
@read_only
class Customers:
    hint: str = "Press Ctrl+K (⌘K on a Mac) and type 'acme' or 'order'."


@ui("/orders")
@title("Orders")
@read_only
class Orders:
    hint: str = "You arrived here from the palette (or the menu)."


@app("Global search demo")
class GlobalSearchDemoApp(GlobalSearchSupplier):
    @menu_item("Customers")
    def customers(self) -> Customers:
        return Customers()

    @menu_item("Orders")
    def orders(self) -> Orders:
        return Orders()

    def global_search(self, search_text: str) -> list[GlobalSearchResult]:
        hits = [
            GlobalSearchResult("Acme Corp", "Customer since 2019", "/customers", "Customers"),
            GlobalSearchResult("Globex", "Customer since 2022", "/customers", "Customers"),
            GlobalSearchResult("Order 1042", "Acme Corp — 3 items", "/orders", "Orders"),
            GlobalSearchResult("Order 1043", "Globex — 1 item", "/orders", "Orders"),
        ]
        return [r for r in hits if (search_text or "").lower() in (r.label + " " + r.description).lower()]
