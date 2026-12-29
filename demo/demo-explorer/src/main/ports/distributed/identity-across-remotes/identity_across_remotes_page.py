# Compare the three identity echo views on the demo service.
from mateu_ui.uidl.remote import RemoteCatalogSupplier, RemoteDescriptor
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout, Resolve


@ui("identity-across-remotes")
@title("Identity echo")
class IdentityAcrossRemotes(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/id-forward", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
            MicroFrontend(base_url="http://localhost:8641/id-none", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
            MicroFrontend(base_url="http://localhost:8641/id-custom", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
        ))


class IdentityAcrossRemotesRemotes(RemoteCatalogSupplier):
    def remotes(self):
        return [
            RemoteDescriptor("id-forward", "http://localhost:8641/id-forward", 300, "forward-authorization"),
            RemoteDescriptor("id-none", "http://localhost:8641/id-none", 300, "none"),
            RemoteDescriptor("id-custom", "http://localhost:8641/id-custom", 300, "none"),
        ]
