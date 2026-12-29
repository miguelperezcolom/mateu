# Compare the uncached, per-user and shared counters.
from mateu_ui.uidl.remote import RemoteCatalogSupplier, RemoteDescriptor
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout, Resolve


@ui("fragment-cache")
@title("Cache policies")
class FragmentCaches(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/mf-uncached", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
            MicroFrontend(base_url="http://localhost:8641/mf-cached-user", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
            MicroFrontend(base_url="http://localhost:8641/mf-cached-shared", route="",
                          consumed_route="_empty", resolve=Resolve.SERVER),
        ))


class FragmentCachesRemotes(RemoteCatalogSupplier):
    def remotes(self):
        return [
            RemoteDescriptor("mf-uncached", "http://localhost:8641/mf-uncached", 300, "none"),
            RemoteDescriptor("mf-cached-user", "http://localhost:8641/mf-cached-user", 300, "none"),
            RemoteDescriptor("mf-cached-shared", "http://localhost:8641/mf-cached-shared", 300, "none"),
        ]
