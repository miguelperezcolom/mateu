# The picker updates the total as extras are selected.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import AddOnPicker, AddOn


@ui("visit-extras")
class VisitExtras(ComponentTreeSupplier):
    def component(self):
        return AddOnPicker(
            currency="€", total_label="Extras",
            items=(
                AddOn(id="audio", title="Audio guide", price=5),
                AddOn(id="book", title="Catalogue", price=18),
            ),
        )
