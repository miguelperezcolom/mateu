# The work appears beside its gallery.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import SplitLayout, Text


@ui("gallery-split")
class GallerySplit(ComponentTreeSupplier):
    def component(self):
        return SplitLayout(
            master=Text(text="Gallery 1"),
            detail=Text(text="Sunflowers"),
            # the name folds the panel behind a button on a phone
            master_label="Galleries",
            master_width="16rem",
        )
