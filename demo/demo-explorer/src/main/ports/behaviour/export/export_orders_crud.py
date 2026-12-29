# Search fifty orders by customer, city or status and filter by amount.
from dataclasses import dataclass
from datetime import date as Day, timedelta
from enum import Enum
from typing import Annotated
from uuid import uuid4
from mateu_ui.uidl import Crud, RangeFilter, title, ui


class OrderStatus(Enum):
    OPEN, ON_HOLD, SHIPPED, DELIVERED, CANCELLED = "OPEN", "ON_HOLD", "SHIPPED", "DELIVERED", "CANCELLED"


@dataclass
class Order:
    id: str = ""
    customer: str = ""
    city: str = ""
    status: OrderStatus = OrderStatus.OPEN
    date: Day = Day(2026, 9, 1)
    amount: Annotated[float, RangeFilter()] = 0.0
    items: int = 0


customers = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus Torvalds", "Margaret Hamilton",
        "Dennis Ritchie", "Barbara Liskov", "Ken Thompson", "Radia Perlman", "John Backus"]
cities = ["Palma", "Madrid", "Barcelona", "Valencia", "Sevilla"]
rows = {f"ORD-{1001+i}": Order(f"ORD-{1001+i}", customers[i*7 % 10], cities[i*3 % 5],
        list(OrderStatus)[(i*3 + i//4) % 5], Day(2026, 9, 1) + timedelta(days=i*11 % 60),
        25 + i*37 % 480 + i%4 * 0.25, 1 + i*13 % 9) for i in range(50)}


@ui("export")
@title("Orders — export")
class ExportOrdersCrud(Crud[Order]):
    def csv_exportable(self): return True
    def excel_exportable(self): return True

    def fetch(self, search):
        return [r for r in rows.values() if (search or "").lower() in str(r).lower()]

    def get(self, id):
        return rows.get(id)

    def save(self, row):
        row.id = row.id or str(uuid4())
        rows[row.id] = row

    def delete(self, id):
        rows.pop(id, None)
