# Each column reads the matching key from every row.
from mateu_ui.uidl import ComponentTreeSupplier, PageResult, ui
from mateu_ui.uidl.components import Grid, GridColumn


@ui("gallery-grid")
class GalleryGrid(ComponentTreeSupplier):
    def component(self):
        return Grid(
            content=(
                GridColumn(id="title", label="Title"),
                GridColumn(id="room", label="Room"),
            ),
            page=PageResult(content=[
                {"title": "Sunflowers", "room": "Room 12"},
                {"title": "Water Lilies", "room": "Room 14"},
            ], total_elements=2),
        )
