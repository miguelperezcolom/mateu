# Load the Explorer demo from the same origin.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MicroFrontend


@ui("skeleton-loading")
class SkeletonIsland(ComponentTreeSupplier):
    def component(self):
        return MicroFrontend(
            base_url="", route="/x/behaviour/skeleton-loading/slow",
        )
