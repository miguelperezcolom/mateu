# Apply the labels, formatting and action shortcut used by the order summary.
from typing import Annotated
from mateu_ui.uidl import Help, Label, Message, MessageVariant, Money, Required, shortcut, title, toolbar, ui


@ui("order-summary")
@title("Order summary")
class OrderSummary:
    reference: Annotated[str, Required()] = 'ORD-0042'
    total: Annotated[float, Money(), Label("Total amount"), Help("Taxes included")] = 1499.9

    @toolbar("Save")
    @shortcut("ctrl+alt+s")
    def save(self) -> Message:
        return Message(f"Saved {self.reference} for {self.total}", MessageVariant.SUCCESS)
