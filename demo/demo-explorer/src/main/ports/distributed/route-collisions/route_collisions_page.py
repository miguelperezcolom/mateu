# Open the federated console on the Explorer host.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Anchor, Text, VerticalLayout


@ui("route-collisions")
class RouteCollisions(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            Text(text="Open the console with the browser's developer tools open, and look for the warning about the route 'about'."),
            Anchor(text="Open the federated console — /fed ↗", url="/fed", target="_blank"),
        ))
