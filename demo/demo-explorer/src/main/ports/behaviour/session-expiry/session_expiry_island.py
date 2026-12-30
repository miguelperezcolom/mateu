# Load the Explorer demo from the same origin.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import MicroFrontend


@ui("session-expiry")
class SessionExpiryIsland(ComponentTreeSupplier):
    def component(self):
        return MicroFrontend(
            base_url="/apps/session-expiry", route="", consumed_route="_empty",
        )
