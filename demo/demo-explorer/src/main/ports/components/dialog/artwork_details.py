# The toolbar action opens a dialog with its own close button.
from mateu_ui.uidl import title, toolbar, ui
from mateu_ui.uidl.components import Dialog, Text


@ui("artwork-details")
@title("Collection")
class ArtworkDetails:
    @toolbar("Show details")
    def show_details(self) -> Dialog:
        return Dialog(
            header_title="The Starry Night",
            content=Text(text="Vincent van Gogh, June 1889."),
            close_button_on_header=True,
        )
