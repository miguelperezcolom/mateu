# The status colour distinguishes open incidents from work in progress.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import StatusList, StatusItem


@ui("incidents")
class Incidents(ComponentTreeSupplier):
    def component(self):
        return StatusList(items=(
            StatusItem(id="305", title="Room 305 — air conditioning", description="Reported 08:40",
                       status="Open", status_color="error"),
            StatusItem(id="118", title="Room 118 — leaking tap", description="Plumber on the way",
                       status="In progress", status_color="warning"),
        ))
