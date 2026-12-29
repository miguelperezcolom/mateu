# Open the federated console on the Explorer host.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Anchor, Text, VerticalLayout


@ui("remote-menu")
class RemoteMenuLinks(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            Anchor(text="Open the federated console — /fed ↗", url="/fed", target="_blank"),
            Text(text="Deep links into remote screens (the URL stays on this shell)"),
            Anchor(text="/fed/inventory/stock (Java remote) ↗", url="/fed/inventory/stock", target="_blank"),
            Anchor(text="/fed/orders/order/o-2 (YAML remote, with a path param) ↗", url="/fed/orders/order/o-2", target="_blank"),
            Anchor(text="/fed/help/faq (static bundle) ↗", url="/fed/help/faq", target="_blank"),
        ))
