# Compare a browser request with fast, slow and offline server requests.
from mateu_ui.uidl.remote import RemoteCatalogSupplier, RemoteDescriptor
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout, Resolve


@ui("client-vs-server")
@title("Client resolution")
class ClientVsServer(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/mf-fast", route="",
                          consumed_route="_empty"),
            MicroFrontend(base_url="http://localhost:8641/mf-fast", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
            MicroFrontend(base_url="http://localhost:8641/mf-slow", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER, timeout_ms=300),
            MicroFrontend(base_url="http://127.0.0.1:59999/remote-down", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
        ))


class ClientVsServerRemotes(RemoteCatalogSupplier):
    def remotes(self):
        return [
            RemoteDescriptor("mf-fast", "http://localhost:8641/mf-fast", 300, "none"),
            RemoteDescriptor("mf-slow", "http://localhost:8641/mf-slow", 300, "none"),
            RemoteDescriptor("remote-down", "http://127.0.0.1:59999/remote-down", 300, "none"),
        ]
