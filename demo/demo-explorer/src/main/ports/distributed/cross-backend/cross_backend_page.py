# Embed the sales report from the Python service.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("cross-backend")
@title("Sales reports")
class CrossBackend(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8644", route="/reports/sales",
                          consumed_route=""),
        ))
