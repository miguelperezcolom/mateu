# Move selected orders between Open, On hold and Shipped.
from dataclasses import dataclass
from mateu_ui.core import RunActionRq
from mateu_ui.uidl import ComponentTreeSupplier, Listing, action, drag_rows, title, ui
from mateu_ui.uidl.components import DropZone, MicroFrontend, VerticalLayout


@dataclass
class Order:
    id: str
    customer: str
    city: str
    status: str
    amount: float


customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"]
cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"]
targets = ["Open", "On hold", "Shipped"]
rows = [Order(f"ORD-{1001+i}", customers[i*7%10], cities[i*3%5], targets[(i*3+i//4)%5],
              25 + i*37%480 + i%4*0.25) for i in range(50) if (i*3+i//4)%5 < 3]


@ui("triage-orders")
@title("Order triage")
@drag_rows("order")
class Orders(Listing[Order]):
    def search(self, request, http=None):
        return rows


@ui("drag-rows")
class OrderTriage(ComponentTreeSupplier):
    def component(self):
        zones = [DropZone(title=status, subtitle=str(sum(r.status == status for r in rows)),
                         accept="order", action_id="moveOrders", parameters={"status": status})
                for status in targets]
        return VerticalLayout(content=(*zones, MicroFrontend(base_url="", route="/triage-orders")))

    @action
    def move_orders(self, request: RunActionRq):
        p = request.parameters or {}
        if p.get("status") in targets:
            for row in rows:
                if row.id in p.get("_draggedIds", []):
                    row.status = p["status"]
        return self
