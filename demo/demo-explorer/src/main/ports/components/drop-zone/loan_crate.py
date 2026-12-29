# This destination accepts rows of the artwork drag type.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import DropZone


@ui("loan-crate")
class LoanCrate(ComponentTreeSupplier):
    def component(self):
        return DropZone(
            accept="artwork", title="Crate 1", subtitle="Paris",
        )
