# Render an explicit missing-room page with a way back.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import NotFound


@ui("not-found")
class MissingPagePreview(ComponentTreeSupplier):
    def component(self):
        return NotFound(title="Room not found", message="No such room.",
                        back_label="Rooms", back_route="/x/behaviour/row-route")
