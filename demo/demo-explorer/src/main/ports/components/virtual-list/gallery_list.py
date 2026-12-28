# A virtual list takes a page of components.
from mateu_ui.uidl import ComponentTreeSupplier, PageResult, ui
from mateu_ui.uidl.components import VirtualList, Text


@ui("gallery-list")
class GalleryList(ComponentTreeSupplier):
    def component(self):
        return VirtualList(
            page=PageResult(content=[Text(text="Sunflowers"), Text(text="Water Lilies")], total_elements=2),
            style="height: 12rem;",
        )
