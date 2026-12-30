# Compare content alone, compact actions and the page header.
from mateu_ui.uidl.remote import RemoteCatalogSupplier, RemoteDescriptor
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout, Resolve, EmbeddedChrome


@ui("embedded-chrome")
@title("Page headers")
class EmbeddedChromes(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/mf-page", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER, chrome=EmbeddedChrome.NONE),
            MicroFrontend(base_url="http://localhost:8641/mf-page", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER, chrome=EmbeddedChrome.COMPACT),
            MicroFrontend(base_url="http://localhost:8641/mf-page", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER, chrome=EmbeddedChrome.PAGE),
        ))


class EmbeddedChromesRemotes(RemoteCatalogSupplier):
    def remotes(self):
        return [
            RemoteDescriptor("mf-page", "http://localhost:8641/mf-page", 300, "none"),
        ]
