# The notification gives a short update about a loan.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Notification


@ui("loan-notice")
class LoanNotice(ComponentTreeSupplier):
    def component(self):
        return Notification(
            title="Loan 42", text="Approved",
        )
