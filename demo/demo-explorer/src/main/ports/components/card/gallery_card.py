# The content slot holds the work on display.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Card, Text


@ui("gallery-card")
class GalleryCard(ComponentTreeSupplier):
    def component(self):
        return Card(
            content=Text(text="Sunflowers — Room 12"),
        )
