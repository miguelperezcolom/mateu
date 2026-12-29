# Spacing separates the two labels in a row.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import HorizontalLayout, Text


@ui("room-labels")
class RoomLabels(ComponentTreeSupplier):
    def component(self):
        return HorizontalLayout(
            spacing=True,
            content=(Text(text="Room 12"), Text(text="Sunflowers")),
        )
