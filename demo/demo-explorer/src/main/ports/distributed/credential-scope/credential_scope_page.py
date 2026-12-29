# Show the public echo outside the federated menu.
from mateu_ui.uidl import ComponentTreeSupplier, title, ui
from mateu_ui.uidl.components import MicroFrontend, VerticalLayout


@ui("credential-scope")
@title("Public echo")
class CredentialScope(ComponentTreeSupplier):
    def component(self):
        return VerticalLayout(spacing=True, content=(
            MicroFrontend(base_url="http://localhost:8641/id-none", route="",
                          consumed_route="_empty"),
        ))
