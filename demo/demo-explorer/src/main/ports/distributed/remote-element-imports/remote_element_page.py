# Load the inventory page that imports its own custom element.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("remote-element-imports")
@title("Remote element")
class RemoteElement(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/inventory", route="/element",
                          consumed_route=""),
        ))
