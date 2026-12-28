# Two flexible tracks share the available space.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import ResponsiveGrid, GridTrack, Text


@ui("gallery-columns")
class GalleryColumns(ComponentTreeSupplier):
    def component(self):
        return ResponsiveGrid(
            columns=(GridTrack.fill(), GridTrack.fill()),
            gap="1rem",
            content=(Text(text="Paintings"), Text(text="Sculpture")),
        )
