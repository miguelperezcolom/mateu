# Group price and stock changes by save time in the product history.
from dataclasses import dataclass
from datetime import datetime
from mateu_ui.uidl import AuditEntry, Auditable, Crud, ListingData, title, ui


@dataclass
class Product:
    id: str = ""
    name: str = ""
    price: float = 0.0
    stock: int = 0


rows = {f"P-{1+i}": Product(f"P-{1+i}", f"Product {1+i}", 5.0 + i*7 % 60, i*11 % 30) for i in range(50)}
start = datetime(2026, 11, 2, 10, 30)
trail = [
    AuditEntry(start, "ada", "update", "P-1 price", "4.5", "5.0"),
    AuditEntry(start, "ada", "update", "P-1 stock", "3", "0"),
]


@ui("audit-history")
@title("Price list")
class PricesCrud(Crud[Product], Auditable):
    def fetch(self, search): return rows.values()
    def get(self, id): return rows.get(id)
    def can_create(self): return False
    def can_delete(self): return False

    def save(self, row):
        old = rows[row.id]
        now = datetime.now()
        for field in ("price", "stock"):
            before, after = getattr(old, field), getattr(row, field)
            if before != after:
                trail.append(AuditEntry(now, "you", "update", f"{row.id} {field}", str(before), str(after)))
        rows[row.id] = row

    def history(self, search_text, filters, pageable, http=None):
        return ListingData.of([e for e in trail if (search_text or "").lower() in f"{e.field} {e.who}".lower()])
