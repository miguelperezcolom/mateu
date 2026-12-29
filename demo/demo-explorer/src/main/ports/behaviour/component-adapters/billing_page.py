# Issue an invoice for the selected billing account.
from dataclasses import asdict, dataclass
from typing import Annotated
from mateu_ui.uidl import AdaptedView, ComponentAdapter, Message, PlainText, title, ui
from mateu_ui.uidl.components import Button, FormField


@dataclass
class Invoice:
    number: str = "INV-2026-0042"
    customer: str = "Bodegas Riojanas S.A."
    lines: int = 12
    total: float = 1450.75

    def issue(self):
        return Message.success(f"Issued {self.number} to {self.customer} · {self.lines} lines · {self.total}")


class InvoiceAdapter(ComponentAdapter[Invoice]):
    def type(self):
        return Invoice

    def adapt(self, invoice):
        return AdaptedView(components=[
            FormField(field_id="number", label="Number"),
            FormField(field_id="customer", label="Customer"),
            FormField(field_id="lines", label="Lines", data_type="integer"),
            FormField(field_id="total", label="Total (€)", data_type="number"),
            Button(label="Issue invoice", action_id="issue"),
        ], state=asdict(invoice), actions=["issue"])

    def deserialize(self, state):
        return Invoice(**{k: state[k] for k in asdict(Invoice()) if k in state})


@ui("component-adapters")
@title("Billing")
class BillingPage:
    account: Annotated[str, PlainText()] = "ACC-7781 · Bodegas Riojanas"
    invoice: Invoice = Invoice()
