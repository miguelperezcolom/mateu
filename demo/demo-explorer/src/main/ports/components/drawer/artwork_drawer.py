# The toolbar action opens a drawer.
from mateu_ui.uidl import title, toolbar, ui
from mateu_ui.uidl.components import Drawer, Text


@ui("artwork-drawer")
@title("Collection")
class ArtworkDrawer:
    @toolbar("Show details")
    def show_details(self) -> Drawer:
        return Drawer(
            header_title="The Starry Night",
            content=Text(text="Vincent van Gogh, June 1889."),
        )
