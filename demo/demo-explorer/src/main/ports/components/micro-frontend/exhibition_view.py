# A relative route loads another page from this Explorer.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MicroFrontend


@ui("exhibition-view")
class ExhibitionView(ComponentTreeSupplier):
    def component(self):
        return MicroFrontend(
            base_url="", route="/x/components/micro-frontend/exhibition",
        )
