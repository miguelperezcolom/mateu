# Select a supplier to change it, or add one with the same editor.
from dataclasses import dataclass
from typing import Annotated
from mateu_ui.uidl import OnRowSelected, ReadOnly, button, title, ui


@dataclass
class Supplier:
    id: str
    name: str
    country: str


countries = ["Spain", "Portugal", "France", "Italy"]
rows = {f"SUP-{10+i}": Supplier(f"SUP-{10+i}", f"Supplier {10+i}", countries[i%4]) for i in range(50)}


@ui("crud-labels")
@title("Suppliers")
class SuppliersCrud:
    suppliers: Annotated[list[Supplier], ReadOnly(), OnRowSelected("pick")] = list(rows.values())
    id: Annotated[str, ReadOnly()] = ""
    name: str = ""
    country: str = ""

    def pick(self, row: Supplier):
        self.id = row.id
        return self.change()

    @button("Add supplier")
    def add(self):
        self.id = self.name = self.country = ""
        return self

    @button("Change")
    def change(self):
        row = rows.get(self.id, Supplier("", "", ""))
        self.name, self.country = row.name, row.country
        return self

    @button("Save supplier")
    def save(self):
        self.id = self.id or f"SUP-{10 + len(rows)}"
        rows[self.id] = Supplier(self.id, self.name, self.country)
        self.suppliers = list(rows.values())
        return self

    @button("Discard")
    def discard(self):
        return self.change()
