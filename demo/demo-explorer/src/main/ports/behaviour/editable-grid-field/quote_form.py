# Edit the line items and recalculate the quote total.
from dataclasses import dataclass
from typing import Annotated
from mateu_ui.uidl import InlineEditing, ReadOnly, button, title, ui


@dataclass
class Line:
    concept: str = ""
    quantity: int = 0
    price: float = 0


@ui("editable-grid-field")
@title("Quote")
class QuoteForm:
    customer: str = "Acme"
    lines: Annotated[list[Line], InlineEditing()] = [Line("Consulting", 2, 450), Line("Travel", 1, 120)]
    total: Annotated[float, ReadOnly()] = 1020

    @button("Recalculate")
    def recalculate(self):
        self.total = sum(line.quantity * line.price for line in self.lines)
        return self
