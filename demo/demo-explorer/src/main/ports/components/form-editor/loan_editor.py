# The editor starts with one text field for the borrowing museum.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import FormEditor


@ui("loan-editor")
class LoanEditor(ComponentTreeSupplier):
    def component(self):
        return FormEditor(
            value="{\"name\":\"Loan\",\"fields\":[{\"id\":\"museum\",\"label\":\"Museum\",\"dataType\":\"string\"}]}",
        )
