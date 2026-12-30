# The loan status stays visible after the notification disappears.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import HorizontalLayout, Notification, Text


@ui("loan-notice")
class LoanNotice(ComponentTreeSupplier):
    def component(self):
        return HorizontalLayout(
            spacing=True,
            content=(Text(text="Loan 42 · Approved"), Notification(title="Loan 42", text="Approved")),
        )
