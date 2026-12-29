# Open the Help Center on the local file server.
from mateu_ui.uidl import ComponentTreeSupplier, ui
from mateu_ui.uidl.components import Anchor, Text, VerticalLayout


@ui("static-bundle")
class StaticBundle(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            Text(text="Served by a 40-line Node file server standing in for a CDN — no Mateu, no Java behind it."),
            Anchor(text="Open the bundle ↗", url="http://localhost:8643/", target="_blank"),
            Anchor(text="Deep link: /contact ↗", url="http://localhost:8643/contact", target="_blank"),
            Anchor(text="Its manifest.json ↗", url="http://localhost:8643/manifest.json", target="_blank"),
        ))
