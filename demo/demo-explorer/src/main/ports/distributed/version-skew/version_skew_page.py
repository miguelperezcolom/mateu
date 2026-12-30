# Keep the stock page open while the inventory service restarts.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("version-skew")
@title("Stock monitor")
class VersionSkew(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/inventory", route="/stock",
                          consumed_route=""),
        ))
