# A standard HTML tag displays plain text.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Element


@ui("opening-hours")
class OpeningHours(ComponentTreeSupplier):
    def component(self):
        return Element(
            name="strong", content="Open until 18:00",
        )
