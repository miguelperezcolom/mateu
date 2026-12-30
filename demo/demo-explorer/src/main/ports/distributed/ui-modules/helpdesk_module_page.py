# Embed the helpdesk module mounted by the Java service.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("ui-modules")
@title("Helpdesk module")
class HelpdeskModule(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/helpdesk", route="",
                          consumed_route="_empty"),
        ))
