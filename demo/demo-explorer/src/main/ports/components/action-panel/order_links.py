# The Python twin (mateu-ui): the action panel drawn inline as a record page's link cloud; each link
# runs the method named by its action_id — notes and payments open a drawer.
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, ui
from mateu_ui.uidl import components as fluent


def _item(label, action_id, count=None):
    return fluent.ActionPanelItem(label=label, action_id=action_id, parameters={"order": "1042"}, count=count)


@ui("order-links")
class OrderLinks(ComponentTreeSupplier):
    def component(self):
        return fluent.VerticalLayout(content=(
            fluent.Text(text="Order 1042 · Northwind Traders · 3 lines · 1,284.00 EUR"),
            fluent.ActionPanel(
                id="related",
                label="Related",
                inline=True,
                columns=3,
                hide_unpopulated_toggle=True,
                categories=(
                    fluent.ActionPanelCategory(title="Activity", actions=(
                        _item("Notes", "notes", 3), _item("Changes", "changes", 5), _item("Tasks", "tasks"))),
                    fluent.ActionPanelCategory(title="Billing", actions=(
                        _item("Payments", "payments", 12), _item("Invoices", "invoices", 2), _item("Refunds", "refunds"))),
                    fluent.ActionPanelCategory(title="Shipping", actions=(
                        _item("Shipments", "shipments", 1), _item("Returns", "returns"), _item("Documents", "documents"))),
                ),
            ),
        ))

    @action
    def notes(self):
        return fluent.Drawer(header_title="Notes · order 1042",
                             content=fluent.Text(text="3 notes: call before delivery; gift wrap; invoice to head office."))

    @action
    def payments(self):
        return fluent.Drawer(header_title="Payments · order 1042",
                             content=fluent.Text(text="12 payments, 1,284.00 EUR in total."))

    @action
    def changes(self) -> Message:
        return Message("5 changes since the order was placed.")
