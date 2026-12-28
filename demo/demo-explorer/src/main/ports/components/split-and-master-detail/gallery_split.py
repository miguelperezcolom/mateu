# The work appears beside its gallery.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import SplitLayout, Text


@ui("gallery-split")
class GallerySplit(ComponentTreeSupplier):
    def component(self):
        return SplitLayout(
            master=Text(text="Gallery 1"),
            detail=Text(text="Sunflowers"),
        )
