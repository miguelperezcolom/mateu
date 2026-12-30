# Open the federated console on the Explorer host.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Anchor, Text, VerticalLayout


@ui("static-remote")
class StaticRemote(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            Text(text="In the console, open Help Center: the browser reads the bundle's manifest.json and answers every load of the section from it — no request reaches any server but the file host."),
            Anchor(text="/fed/help/faq ↗", url="/fed/help/faq", target="_blank"),
            Anchor(text="/fed/help/contact ↗", url="/fed/help/contact", target="_blank"),
        ))
