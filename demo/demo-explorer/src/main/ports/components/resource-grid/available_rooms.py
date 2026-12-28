# A disabled room stays visible alongside the available one.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import ResourceGrid, ResourceItem


@ui("available-rooms")
class AvailableRooms(ComponentTreeSupplier):
    def component(self):
        return ResourceGrid(
            columns=2,
            items=(
                ResourceItem(id="102", title="Room 102", status_label="Free"),
                ResourceItem(id="103", title="Room 103", status_label="Booked", disabled=True),
            ),
        )
