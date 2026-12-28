# The panel groups actions for a single loan.
from mateu_ui.uidl import ComponentTreeSupplier, Message, action, ui
from mateu_ui.uidl.components import ActionPanel, ActionPanelCategory, ActionPanelItem


@ui("loan-actions")
class LoanActions(ComponentTreeSupplier):
    def component(self):
        return ActionPanel(
            label="Loan actions",
            categories=(ActionPanelCategory(title="Loans", actions=(
                ActionPanelItem(label="Check status", action_id="checkStatus"),
            )),),
        )

    @action
    def check_status(self) -> Message:
        return Message("Approved")
