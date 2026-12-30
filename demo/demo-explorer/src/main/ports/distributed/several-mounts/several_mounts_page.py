# Open the same route under two mounts.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("several-mounts")
@title("Welcome screens")
class SeveralMounts(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="/yaml-mount", route="/welcome",
                          consumed_route=""),
            MicroFrontend(base_url="/fed", route="/welcome",
                          consumed_route=""),
        ))
