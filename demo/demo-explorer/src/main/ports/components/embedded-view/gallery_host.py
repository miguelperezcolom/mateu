# The embedded form keeps its own guest field.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import EmbeddedView


class Guest:
    name: str = "Ada"


@ui("gallery-host")
class GalleryHost(ComponentTreeSupplier):
    def component(self):
        return EmbeddedView(Guest())
