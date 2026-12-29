# The overview stays in view under the loan title.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import FoldoutLayout, Text


@ui("loan-summary")
class LoanSummary(ComponentTreeSupplier):
    def component(self):
        return FoldoutLayout(
            header_title="Loan 42",
            overview=Text(text="On loan to Paris"),
        )
